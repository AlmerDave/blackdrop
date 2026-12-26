//! Alt+Space, in any app: Blackdrop comes in front as the search bar (summon() in search.js), and goes back after it.

use crate::dock;
use std::{
    sync::atomic::{AtomicBool, AtomicIsize, AtomicU32, Ordering},
    thread,
    time::Duration,
};
use tauri::{Emitter, Manager, WebviewWindow};
use windows::Win32::{
    Foundation::{CloseHandle, HWND},
    System::Threading::{OpenProcess, PROCESS_QUERY_INFORMATION},
    UI::{
        Input::KeyboardAndMouse::{RegisterHotKey, MOD_ALT, MOD_NOREPEAT, VK_SPACE},
        WindowsAndMessaging::{GetForegroundWindow, GetMessageW, GetWindowThreadProcessId, SetForegroundWindow, MSG, WM_HOTKEY},
    },
};

const FOLD: Duration = Duration::from_millis(700); // the bar folds before it goes behind the apps

/// The window you typed in before, to give the keyboard back to.
static BEFORE: AtomicIsize = AtomicIsize::new(0);

/// The search has just opened something: that takes the front from us itself (place.rs).
pub static OPENED: AtomicBool = AtomicBool::new(false);

/// Counts the calls: called again while it folds, it stays in front.
static CALLS: AtomicU32 = AtomicU32::new(0);

/// Windows sends the key to the thread that asked for it.
pub fn listen(win: WebviewWindow) {
    thread::spawn(move || {
        // SAFETY: plain calls; msg outlives them, and no window is involved.
        unsafe {
            if let Err(e) = RegisterHotKey(None, 1, MOD_ALT | MOD_NOREPEAT, VK_SPACE.0.into()) {
                eprintln!("[blackdrop] another program has Alt+Space: {e}");
                if let Some(tray) = win.app_handle().tray_by_id(crate::TRAY) {
                    let _ = tray.set_tooltip(Some("Blackdrop (Alt+Space is taken by another program)"));
                }
                return;
            }
            let mut msg = MSG::default();
            while GetMessageW(&mut msg, None, 0, 0).0 > 0 {
                if msg.message == WM_HOTKEY {
                    let _ = win.emit("summon", ());
                }
            }
        }
    });
}

fn own(window: &WebviewWindow) -> Result<HWND, String> {
    Ok(HWND(window.hwnd().map_err(|e| e.to_string())?.0))
}

/// Whether a program runs above us, as administrator.
fn out_of_reach(pid: u32) -> bool {
    // SAFETY: the handle is closed right here.
    unsafe { OpenProcess(PROCESS_QUERY_INFORMATION, false, pid).map(|h| CloseHandle(h)) }.is_err()
}

/// While a program run as administrator is in front, Windows drops the keys we press and hides the mouse button from us.
/// Then we go in front instead, which it allows right after a click on us. (Some PC makers' helpers,
/// which have no window, are in front now and then.)
pub fn clear_way(window: &WebviewWindow) {
    let Ok(hwnd) = own(window) else { return };
    let mut pid = 0;
    // SAFETY: plain questions; hwnd is this app's own live window.
    unsafe {
        GetWindowThreadProcessId(GetForegroundWindow(), Some(&mut pid));
        if pid != 0 && out_of_reach(pid) {
            let _ = SetForegroundWindow(hwnd);
        }
    }
}

/// In front of the apps, with the keyboard. Also when it was hidden from the tray.
#[tauri::command]
pub fn come_forward(window: WebviewWindow) -> Result<(), String> {
    if crate::fullscreen_app_running() {
        return Err("a fullscreen app has just started".into()); // the page hears of it up to 2 s late
    }
    CALLS.fetch_add(1, Ordering::Relaxed);
    let hwnd = own(&window)?;
    // SAFETY: only asks which window has the keyboard.
    let before = unsafe { GetForegroundWindow() };
    if before != hwnd {
        BEFORE.store(before.0 as isize, Ordering::Relaxed);
    }
    window.show().map_err(|e| e.to_string())?;
    dock::set_layer(&window, true)?;
    crate::set_keys(&window, true).map_err(|e| e.to_string())?; // the page takes it back after the search
    // SAFETY: hwnd is this app's own live window. Windows allows it: the last key pressed was ours.
    if unsafe { SetForegroundWindow(hwnd) }.as_bool() { Ok(()) } else { Err("Windows did not give it the keyboard".into()) }
}

/// Back to its own layer once it has folded. The keyboard goes back to where it was, unless it has moved on by itself.
#[tauri::command]
pub fn step_back(window: WebviewWindow, give_back: bool) -> Result<(), String> {
    let hwnd = own(&window)?;
    let before = BEFORE.swap(0, Ordering::Relaxed); // for this call only
    OPENED.store(!give_back, Ordering::Relaxed);
    // SAFETY: only asks which window has the keyboard.
    if give_back && unsafe { GetForegroundWindow() } == hwnd {
        crate::place::give_front(HWND(before as *mut _));
    }
    let call = CALLS.load(Ordering::Relaxed);
    thread::spawn(move || {
        thread::sleep(FOLD);
        let win = window.clone();
        let _ = window.run_on_main_thread(move || {
            if CALLS.load(Ordering::Relaxed) != call {
                return;
            }
            if let Err(e) = dock::set_layer(&win, crate::in_front() || dock::docked()) {
                eprintln!("[blackdrop] could not go back behind the apps: {e}");
            }
        });
    });
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn our_own_program_is_in_reach_and_the_system_is_not() {
        assert!(!out_of_reach(std::process::id()));
        assert!(out_of_reach(4)); // Windows itself is always process 4
    }
}
