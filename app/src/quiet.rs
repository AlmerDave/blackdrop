// Whether Blackdrop should keep its voice down: the PC is muted, or something is recording from the microphone (a call).
use windows::{
    core::Result,
    Win32::{
        Media::Audio::{
            eCapture, eCommunications, eConsole, eRender, AudioSessionStateActive, Endpoints::IAudioEndpointVolume,
            IAudioSessionManager2, IMMDeviceEnumerator, MMDeviceEnumerator,
        },
        System::Com::{CoCreateInstance, CoInitializeEx, CLSCTX_ALL, COINIT_MULTITHREADED},
    },
};

/// Asked about once a second. No speakers or no microphone counts as "not muted" and "no call".
pub fn keep_quiet() -> bool {
    // SAFETY: only starts COM on the calling thread; "already initialized" is fine.
    let _ = unsafe { CoInitializeEx(None, COINIT_MULTITHREADED) };
    muted().unwrap_or(false) || recording().unwrap_or(false)
}

fn muted() -> Result<bool> {
    // SAFETY: plain COM calls; every interface is released when it drops.
    unsafe {
        let devices: IMMDeviceEnumerator = CoCreateInstance(&MMDeviceEnumerator, None, CLSCTX_ALL)?;
        let volume: IAudioEndpointVolume = devices.GetDefaultAudioEndpoint(eRender, eConsole)?.Activate(CLSCTX_ALL, None)?;
        Ok(volume.GetMute()?.as_bool())
    }
}

// shortcut: only the default microphones are looked at; a call on another one goes unnoticed until that matters.
fn recording() -> Result<bool> {
    // SAFETY: as in muted().
    unsafe {
        let devices: IMMDeviceEnumerator = CoCreateInstance(&MMDeviceEnumerator, None, CLSCTX_ALL)?;
        for role in [eConsole, eCommunications] {
            let manager: IAudioSessionManager2 = devices.GetDefaultAudioEndpoint(eCapture, role)?.Activate(CLSCTX_ALL, None)?;
            let sessions = manager.GetSessionEnumerator()?;
            for i in 0..sessions.GetCount()? {
                if sessions.GetSession(i)?.GetState()? == AudioSessionStateActive {
                    return Ok(true);
                }
            }
        }
        Ok(false)
    }
}
