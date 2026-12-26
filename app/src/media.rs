// Reads and controls the Spotify app through the media overlay Windows keeps, and ignores every other player.
// No Spotify login: this is the same feed the volume flyout uses.
use base64::Engine;
use serde::Serialize;
use std::time::{SystemTime, UNIX_EPOCH};
use windows::Media::Control::{
    GlobalSystemMediaTransportControlsSession as Session,
    GlobalSystemMediaTransportControlsSessionManager as Manager,
    GlobalSystemMediaTransportControlsSessionPlaybackStatus as Status,
};
use windows::Storage::Streams::DataReader;

/// Seconds between 1601-01-01 (Windows DateTime epoch) and 1970-01-01.
const WINDOWS_TO_UNIX_SECS: f64 = 11_644_473_600.0;
const TICKS_PER_SEC: f64 = 10_000_000.0;

#[derive(Serialize, Clone)]
pub struct Track {
    pub title: String,
    pub artist: String,
    pub playing: bool,
    pub position: f64,
    pub duration: f64,
}

pub fn manager() -> windows::core::Result<Manager> {
    Manager::RequestAsync()?.get()
}

/// The Spotify app's session, or None while Spotify is closed. Spotify in a browser tab counts as the browser.
pub fn pick(mgr: &Manager) -> Option<Session> {
    let sessions = mgr.GetSessions().ok()?;
    sessions.into_iter().find(is_spotify)
}

fn is_spotify(s: &Session) -> bool {
    s.SourceAppUserModelId()
        .map(|id| id.to_string().to_lowercase().contains("spotify"))
        .unwrap_or(false)
}

pub fn track(s: &Session) -> windows::core::Result<Track> {
    let props = s.TryGetMediaPropertiesAsync()?.get()?;
    let playing = s.GetPlaybackInfo()?.PlaybackStatus()? == Status::Playing;
    let tl = s.GetTimelineProperties()?;
    let duration = ((tl.EndTime()?.Duration - tl.StartTime()?.Duration) as f64 / TICKS_PER_SEC).max(0.0);
    // Spotify only refreshes the timeline on seeks and track changes, so move it forward ourselves.
    let mut position = tl.Position()?.Duration as f64 / TICKS_PER_SEC;
    if playing {
        position += seconds_since(tl.LastUpdatedTime()?.UniversalTime);
    }
    Ok(Track {
        title: props.Title()?.to_string(),
        artist: props.Artist()?.to_string(),
        playing,
        position: position.clamp(0.0, duration),
        duration,
    })
}

fn seconds_since(windows_ticks: i64) -> f64 {
    let now = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs_f64())
        .unwrap_or(0.0)
        + WINDOWS_TO_UNIX_SECS;
    (now - windows_ticks as f64 / TICKS_PER_SEC).max(0.0)
}

/// Album art as a data: URL, ready for CSS.
pub fn art(s: &Session) -> windows::core::Result<String> {
    let props = s.TryGetMediaPropertiesAsync()?.get()?;
    let stream = props.Thumbnail()?.OpenReadAsync()?.get()?;
    let size = stream.Size()? as u32;
    let reader = DataReader::CreateDataReader(&stream)?;
    reader.LoadAsync(size)?.get()?;
    let mut bytes = vec![0u8; size as usize];
    reader.ReadBytes(&mut bytes)?;
    let mime = stream.ContentType()?.to_string();
    let mime = if mime.is_empty() { "image/jpeg".to_string() } else { mime };
    Ok(format!(
        "data:{mime};base64,{}",
        base64::engine::general_purpose::STANDARD.encode(bytes)
    ))
}

pub fn command(cmd: &str, position: Option<f64>) -> Result<(), String> {
    let mgr = manager().map_err(|e| e.to_string())?;
    let Some(s) = pick(&mgr) else { return Ok(()) };
    let op = match cmd {
        "toggle" => s.TryTogglePlayPauseAsync(),
        "next" => s.TrySkipNextAsync(),
        "prev" => s.TrySkipPreviousAsync(),
        "seek" => {
            let sec = position.filter(|p| p.is_finite() && *p >= 0.0).ok_or("seek needs a position in seconds")?;
            s.TryChangePlaybackPositionAsync((sec * TICKS_PER_SEC) as i64)
        }
        other => return Err(format!("unknown media command: {other}")),
    };
    op.and_then(|op| op.get()).map(|_| ()).map_err(|e| e.to_string())
}
