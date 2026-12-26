// The desktop pet's Windows side: which windows are open and where, and holding on to one of them, so Blackdrop rides
// along when it is moved. Where it climbs and when is the page's business (ui/pet.js).
use std::{
    ffi::c_void,
    sync::{
        atomic::{AtomicBool, Ordering},
        Mutex,
    },
    thread,
    time::Duration,
};

use serde::{Deserialize, Serialize};
use tauri::WebviewWindow;
use windows::{
    core::BOOL,
    Win32::{
        Foundation::{HWND, LPARAM, RECT},
        Graphics::Dwm::{DwmGetWindowAttribute, DWMWA_EXTENDED_FRAME_BOUNDS},
        UI::WindowsAndMessaging::{
            EnumWindows, GetWindowLongW, GetWindowRect, IsIconic, IsWindowVisible, IsZoomed, SetWindowPos, GWL_EXSTYLE,
            SWP_NOACTIVATE, SWP_NOSIZE, SWP_NOZORDER, WS_EX_TRANSPARENT,
        },
    },
};

use crate::seen::{class_name, cloaked, ordinary, solid};

const FOLLOW_EVERY: Duration = Duration::from_millis(5); // more often than the screen draws, so it does not lag behind
const FOLLOW_HIDDEN: Duration = Duration::from_millis(200); // hidden from the tray, or for a fullscreen app

/// One window as you see it, in physical pixels. `perch`: an ordinary one, not maximized, that Blackdrop may climb.
#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct Open {
    id: isize,
    x: i32,
    y: i32,
    w: i32,
    h: i32,
    perch: bool,
}

/// The window it is on, and how far its own top left corner is from that one's, in pixels.
#[derive(Clone, Copy, Debug, PartialEq, Deserialize)]
pub struct Hold {
    id: isize,
    x: i32,
    y: i32,
}

static HOLD: Mutex<Option<Hold>> = Mutex::new(None);
/// A thread is following it.
static FOLLOWS: AtomicBool = AtomicBool::new(false);

fn held() -> Option<Hold> {
    *HOLD.lock().unwrap_or_else(|e| e.into_inner())
}

/// What you see of a window: without the wide edge Windows leaves round it for the mouse.
fn frame(hwnd: HWND) -> Option<RECT> {
    let mut at = RECT::default();
    let size = std::mem::size_of::<RECT>() as u32;
    // SAFETY: both only fill the rectangle, and refuse a window that is gone.
    unsafe {
        DwmGetWindowAttribute(hwnd, DWMWA_EXTENDED_FRAME_BOUNDS, (&raw mut at).cast::<c_void>(), size)
            .or_else(|_| GetWindowRect(hwnd, &mut at))
            .ok()?;
    }
    (at.left < at.right && at.top < at.bottom).then_some(at)
}

/// It is where its frame says. Minimized, Windows parks it far off the screen; maximized, there is no edge to sit on.
fn stands(hwnd: HWND) -> bool {
    // SAFETY: plain questions about a window, which may be gone by now.
    unsafe { IsWindowVisible(hwnd).as_bool() && !IsIconic(hwnd).as_bool() && !IsZoomed(hwnd).as_bool() }
}

struct Look {
    own: HWND,
    open: Vec<Open>,
}

/// One window, front to back: notes every one that hides what is behind it.
unsafe extern "system" fn note(hwnd: HWND, look: LPARAM) -> BOOL {
    let look = &mut *(look.0 as *mut Look);
    let ex = GetWindowLongW(hwnd, GWL_EXSTYLE) as u32;
    let hides = hwnd != look.own && IsWindowVisible(hwnd).as_bool() && !IsIconic(hwnd).as_bool() && ex & WS_EX_TRANSPARENT.0 == 0;
    if !hides || cloaked(hwnd) || !solid(hwnd) || passing(hwnd) {
        return true.into();
    }
    if let Some(at) = frame(hwnd) {
        let (w, h) = (at.right - at.left, at.bottom - at.top);
        look.open.push(Open { id: hwnd.0 as isize, x: at.left, y: at.top, w, h, perch: ordinary(hwnd) && !IsZoomed(hwnd).as_bool() });
    }
    true.into()
}

/// The desktop itself, or an open menu: neither takes its place on the edge.
unsafe fn passing(hwnd: HWND) -> bool {
    matches!(class_name(hwnd).as_str(), "Progman" | "WorkerW" | "#32768")
}

fn open_windows(own: HWND) -> Vec<Open> {
    let mut look = Look { own, open: Vec::new() };
    // SAFETY: `note` gets a pointer to `look` and runs only during this call.
    let _ = unsafe { EnumWindows(Some(note), LPARAM(&raw mut look as isize)) };
    look.open
}

/// The open windows but our own, front to back.
#[tauri::command]
pub async fn windows(window: WebviewWindow) -> Result<Vec<Open>, String> {
    let own = window.hwnd().map_err(|e| e.to_string())?.0 as isize;
    Ok(open_windows(HWND(own as *mut _)))
}

fn place(own: HWND, at: RECT, hold: Hold) {
    // SAFETY: own is this app's own live window.
    let _ = unsafe { SetWindowPos(own, None, at.left + hold.x, at.top + hold.y, 0, 0, SWP_NOSIZE | SWP_NOZORDER | SWP_NOACTIVATE) };
}

/// Holds on to a window at this place, or lets go.
#[tauri::command]
pub fn perch_hold(window: WebviewWindow, hold: Option<Hold>) -> Result<(), String> {
    *HOLD.lock().unwrap_or_else(|e| e.into_inner()) = hold;
    let Some(hold) = hold else { return Ok(()) };
    let own = window.hwnd().map_err(|e| e.to_string())?.0 as isize;
    let target = HWND(hold.id as *mut _);
    if let (true, Some(at)) = (stands(target), frame(target)) {
        place(HWND(own as *mut _), at, hold);
    }
    if !FOLLOWS.swap(true, Ordering::Relaxed) {
        thread::spawn(move || follow(HWND(own as *mut _)));
    }
    Ok(())
}

/// Moves ours whenever the window it is on has moved, until it lets go. A step along the edge is not its business:
/// `perch_hold` has moved ours already.
fn follow(own: HWND) {
    let mut last = None;
    loop {
        let Some(hold) = held() else {
            FOLLOWS.store(false, Ordering::Relaxed);
            // Asked to hold again just now, while this one still counted as at work: then it goes on.
            if held().is_none() || FOLLOWS.swap(true, Ordering::Relaxed) {
                return;
            }
            continue;
        };
        let target = HWND(hold.id as *mut _);
        if let (true, Some(at)) = (stands(target), frame(target)) {
            let now = (hold.id, at.left, at.top);
            if last.is_some_and(|l| l != now) {
                if let Some(hold) = held().filter(|h| h.id == hold.id) { // asked again: it may have taken a step since, or let go
                    place(own, at, hold);
                }
            }
            last = Some(now);
        }
        // SAFETY: a plain question about this app's own window.
        let seen = unsafe { IsWindowVisible(own) }.as_bool();
        thread::sleep(if seen { FOLLOW_EVERY } else { FOLLOW_HIDDEN });
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use windows::{
        core::w,
        Win32::UI::WindowsAndMessaging::{
            CreateWindowExW, DestroyWindow, ShowWindow, SW_SHOWNOACTIVATE, WINDOW_EX_STYLE, WS_EX_NOACTIVATE, WS_OVERLAPPEDWINDOW, WS_POPUP,
        },
    };

    /// A window far off every screen, so nobody sees the test.
    fn made(title: windows::core::PCWSTR, plain: bool) -> HWND {
        let style = if plain { WS_OVERLAPPEDWINDOW } else { WS_POPUP };
        let ex: WINDOW_EX_STYLE = WS_EX_NOACTIVATE;
        // SAFETY: made and shown on this test's own thread, destroyed by it.
        unsafe {
            let hwnd = CreateWindowExW(ex, w!("Static"), title, style, -20000, -20000, 500, 300, None, None, None, None).unwrap();
            let _ = ShowWindow(hwnd, SW_SHOWNOACTIVATE);
            hwnd
        }
    }

    #[test]
    fn lists_an_ordinary_window_and_leaves_out_our_own() {
        let (plain, bare) = (made(w!("Blackdrop test"), true), made(w!(""), false));
        let find = |own, hwnd: HWND| open_windows(own).into_iter().find(|o| o.id == hwnd.0 as isize);
        let (seen, panel, own) = (find(HWND::default(), plain), find(HWND::default(), bare), find(plain, plain));
        // SAFETY: both were made here.
        unsafe {
            DestroyWindow(plain).unwrap();
            DestroyWindow(bare).unwrap();
        }
        let seen = seen.expect("the test window is in the list");
        assert!(seen.perch && seen.w > 400 && seen.h > 250, "{seen:?}");
        assert!(!panel.expect("so is the bare one").perch);
        assert_eq!(own, None);
    }

    #[test]
    fn a_window_that_is_gone_holds_nothing() {
        let hwnd = made(w!("Blackdrop test"), true);
        assert!(stands(hwnd) && frame(hwnd).is_some());
        // SAFETY: made here.
        unsafe { DestroyWindow(hwnd).unwrap() };
        assert!(!stands(hwnd) && frame(hwnd).is_none());
    }
}
