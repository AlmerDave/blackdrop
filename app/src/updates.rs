//! Updates: looks for a newer Blackdrop now and then, and fetches and installs it once the page has your yes (ui/update.js). Tauri's
//! updater does the work. What it fetched has to carry the signature of our key (tauri.conf.json), or it is never run.

use std::{
    ffi::OsString,
    sync::{Mutex, MutexGuard},
    thread,
    time::Duration,
};

use serde::Serialize;
use tauri::{async_runtime::block_on, AppHandle, Emitter, State};
use tauri_plugin_updater::{Update, UpdaterExt};

const FIRST: Duration = Duration::from_secs(30); // after the start: signing in, the internet may not be up before
const AGAIN: Duration = Duration::from_secs(6 * 3600);
const SOON: Duration = Duration::from_secs(10 * 60); // it could not look
const ANSWER: Duration = Duration::from_secs(20); // for the small file that names the newest version
const STALL: Duration = Duration::from_secs(30); // without a single byte the download is given up on
const STEP: f64 = 0.01; // the page hears of every hundredth that has come in

/// The newer version that was found, and the one that was fetched, with its installer.
#[derive(Default)]
pub struct Plate {
    found: Mutex<Option<Update>>,
    eaten: Mutex<Option<(Update, Vec<u8>)>>,
}

/// What the page is told. now: you asked for it in the panel.
#[derive(Clone, Serialize)]
struct News {
    version: String,
    now: bool,
}

fn held<T>(what: &Mutex<T>) -> MutexGuard<'_, T> {
    what.lock().unwrap_or_else(|e| e.into_inner())
}

/// The newer version, if there is one. The page is told too, and asks whether it may eat it.
async fn look(app: &AppHandle, now: bool) -> tauri_plugin_updater::Result<Option<String>> {
    let mut over_this = OsString::from("/D="); // the installer's word for "into this folder": wherever this copy lives, with its settings beside it
    over_this.push(crate::exe_dir());
    let updater = app.updater_builder().timeout(ANSWER).configure_client(|c| c.read_timeout(STALL)).installer_arg(over_this).build()?;
    let found = updater.check().await?;
    let version = found.as_ref().map(|u| u.version.clone());
    *held(&tauri::Manager::state::<Plate>(app).found) = found;
    if let Some(version) = version.clone() {
        app.emit_to("main", "update", News { version, now })?;
    }
    Ok(version)
}

/// Tauri's updater leaves the installer it ran in Temp, in a folder like "Blackdrop-0.2.0-updater-YqHPhD".
fn left_over(folder: &str, app: &str) -> bool {
    folder.strip_prefix(app).is_some_and(|rest| rest.starts_with('-') && rest.contains("-updater-"))
}

fn sweep(app: &str) {
    for folder in std::fs::read_dir(std::env::temp_dir()).into_iter().flatten().flatten() {
        if !left_over(&folder.file_name().to_string_lossy(), app) {
            continue;
        }
        if let Err(e) = std::fs::remove_dir_all(folder.path()) {
            eprintln!("[blackdrop] could not clear away an old installer: {e}");
        }
    }
}

/// Looks by itself, as long as the app runs.
pub fn feed(app: AppHandle) {
    thread::spawn(move || {
        thread::sleep(FIRST);
        sweep(&app.package_info().name);
        loop {
            let wait = match block_on(look(&app, false)) {
                Ok(_) => AGAIN,
                Err(e) => {
                    eprintln!("[blackdrop] could not look for updates: {e}");
                    SOON
                }
            };
            thread::sleep(wait);
        }
    });
}

/// For the page: the error is written down here, and it gets the words.
fn said<T>(what: &str, done: tauri_plugin_updater::Result<T>) -> Result<T, String> {
    done.map_err(|e| {
        eprintln!("[blackdrop] {what}: {e}");
        format!("{what}: {e}")
    })
}

/// "Look now" in the panel.
#[tauri::command]
pub async fn update_look(app: AppHandle) -> Result<Option<String>, String> {
    said("could not look for updates", look(&app, true).await)
}

/// How much has come in, 0 to 1, when that is worth telling: a hundredth more than the last time.
fn share(got: u64, total: Option<u64>, told: f64) -> Option<f64> {
    let share = (got as f64 / total.filter(|t| *t > 0)? as f64).min(1.0);
    (share >= told + STEP || (share >= 1.0 && told < 1.0)).then_some(share)
}

#[tauri::command]
pub async fn update_fetch(app: AppHandle, plate: State<'_, Plate>) -> Result<(), String> {
    let update = held(&plate.found).clone().ok_or("no update was found")?;
    let (mut got, mut told) = (0, 0.0);
    let bytes = update.download(
        |more, total| {
            got += more as u64;
            if let Some(now) = share(got, total, told) {
                told = now;
                let _ = app.emit_to("main", "update_share", now);
            }
        },
        || {},
    );
    let bytes = said("the update did not come in", bytes.await)?;
    *held(&plate.eaten) = Some((update, bytes));
    Ok(())
}

/// Starts the installer and closes. It opens Blackdrop again when it is done.
/// shortcut: when Windows refuses to start the installer (an antivirus), the tray icon is gone until the next start.
#[tauri::command]
pub fn update_install(plate: State<'_, Plate>) -> Result<(), String> {
    let (update, bytes) = held(&plate.eaten).take().ok_or("no update was fetched")?;
    said("the update was not installed", update.install(bytes))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_page_hears_of_every_hundredth_and_of_the_end() {
        assert_eq!(share(5, Some(1000), 0.0), None);
        assert_eq!(share(10, Some(1000), 0.0), Some(0.01));
        assert_eq!(share(14, Some(1000), 0.01), None);
        assert_eq!(share(1000, Some(1000), 0.995), Some(1.0));
        assert_eq!(share(1000, Some(1000), 1.0), None);
        assert_eq!(share(1200, Some(1000), 0.5), Some(1.0));
    }

    #[test]
    fn only_our_own_old_installers_are_cleared_away() {
        assert!(left_over("Blackdrop-0.2.0-updater-YqHPhD", "Blackdrop"));
        for other in ["Blackdrop", "Blackdrop-notes", "Blackdrop Test-0.2.0-updater-YqHPhD", "Other-0.2.0-updater-YqHPhD", "blackdrop"] {
            assert!(!left_over(other, "Blackdrop"), "{other}");
        }
    }

    #[test]
    fn a_server_that_does_not_say_how_much_it_sends_is_no_trouble() {
        assert_eq!(share(500, None, 0.0), None);
        assert_eq!(share(500, Some(0), 0.0), None);
    }
}
