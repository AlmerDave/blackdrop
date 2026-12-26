//! Only one Blackdrop at a time. Started again, the second one rings a bell and leaves; the one that runs shows itself.
//! Into game mode and out of it (asleep.rs) one takes over from the other.

use std::{thread, time::{Duration, Instant}};
use tauri::WebviewWindow;
use windows::{
    core::{w, PCWSTR},
    Win32::{
        Foundation::{CloseHandle, GetLastError, ERROR_ALREADY_EXISTS, HANDLE, WAIT_OBJECT_0},
        System::Threading::{CreateEventW, SetEvent, WaitForSingleObject, INFINITE},
    },
};

/// Everybody signed in has a Blackdrop of their own.
const NAME: PCWSTR = w!("Local\\Blackdrop is here");
const HAND_OVER: Duration = Duration::from_secs(10); // for the one before to close: it takes far less
const LOOK_AGAIN: Duration = Duration::from_millis(50);

/// Windows frees it, and the name with it, when the app ends, however it ends.
pub struct Bell(HANDLE);
// SAFETY: a handle to an event may be used on any thread.
unsafe impl Send for Bell {}

/// The bell of this name, and whether somebody had it already.
fn bell(name: PCWSTR) -> windows::core::Result<(HANDLE, bool)> {
    // SAFETY: plain calls; the error is read right after the call that sets it.
    unsafe {
        let bell = CreateEventW(None, false, false, name)?;
        Ok((bell, GetLastError() == ERROR_ALREADY_EXISTS))
    }
}

/// The bell for the first one, or None: another one runs already and has been told.
pub fn first(name: PCWSTR) -> windows::core::Result<Option<Bell>> {
    let (bell, taken) = bell(name)?;
    if !taken {
        return Ok(Some(Bell(bell)));
    }
    // SAFETY: rings the bell just opened, and closes our hold on it.
    unsafe {
        let rung = SetEvent(bell);
        CloseHandle(bell)?;
        rung.map(|()| None)
    }
}

/// Waits for the one before to let go of the name, and does not ring: that one knows. None: it did not in time.
fn take_over(name: PCWSTR, limit: Duration) -> windows::core::Result<Option<Bell>> {
    let until = Instant::now() + limit;
    loop {
        let (bell, taken) = bell(name)?;
        if !taken {
            return Ok(Some(Bell(bell)));
        }
        // SAFETY: only our own hold on it: kept, the name would never be free.
        unsafe { CloseHandle(bell)? };
        if Instant::now() >= until {
            return Ok(None);
        }
        thread::sleep(LOOK_AGAIN);
    }
}

pub fn here() -> windows::core::Result<Option<Bell>> {
    first(NAME)
}

/// Started by the one that leaves.
pub fn next() -> windows::core::Result<Option<Bell>> {
    take_over(NAME, HAND_OVER)
}

impl Bell {
    /// Waits for the next ring. False: it broke.
    pub fn wait(&self) -> bool {
        // SAFETY: the handle lives as long as self.
        unsafe { WaitForSingleObject(self.0, INFINITE) == WAIT_OBJECT_0 }
    }

    pub fn listen(self, win: WebviewWindow) {
        thread::spawn(move || {
            while self.wait() {
                if !crate::dock::hidden() {
                    let _ = win.show(); // the tray may have hidden it
                }
            }
        });
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_second_one_rings_the_first_ones_bell_and_leaves() {
        let name = w!("Local\\Blackdrop test");
        let bell = first(name).unwrap().expect("nobody else has this name");
        assert!(first(name).unwrap().is_none());
        assert!(bell.wait()); // it has rung, or this would wait forever
    }

    #[test]
    fn the_next_one_waits_without_ringing() {
        let name = w!("Local\\Blackdrop test next");
        let bell = first(name).unwrap().expect("nobody else has this name");
        let leaving = thread::spawn(move || {
            let bell = bell; // all of it: only a Bell may go to another thread
            thread::sleep(Duration::from_millis(200));
            // SAFETY: a look without waiting, then the handle is let go as the end of the app would.
            unsafe {
                let rung = WaitForSingleObject(bell.0, 0) == WAIT_OBJECT_0;
                CloseHandle(bell.0).unwrap();
                rung
            }
        });
        let began = Instant::now();
        assert!(take_over(name, Duration::from_secs(5)).unwrap().is_some());
        assert!(began.elapsed() >= Duration::from_millis(200));
        assert!(!leaving.join().unwrap());
    }

    #[test]
    fn the_next_one_gives_up_when_the_name_stays_taken() {
        let name = w!("Local\\Blackdrop test taken");
        let _bell = first(name).unwrap().expect("nobody else has this name");
        assert!(take_over(name, Duration::from_millis(100)).unwrap().is_none());
    }
}
