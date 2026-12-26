// Whether anybody can see the widget. Nobody can while the tray hides it, the PC is locked, or one maximized window lies
// over all of it: the page then lives on but stops drawing (frame() in ui/goo.js).
use std::{ffi::c_void, thread, time::Duration};

use tauri::{Emitter, WebviewWindow};
use windows::{
    core::BOOL,
    Win32::{
        Foundation::{HWND, LPARAM, RECT},
        Graphics::Dwm::{DwmGetWindowAttribute, DWMWA_CLOAKED},
        UI::{
            Shell::{SHQueryUserNotificationState, QUNS_NOT_PRESENT},
            WindowsAndMessaging::{
                EnumWindows, GetClassNameW, GetLayeredWindowAttributes, GetWindowLongW, GetWindowRect, GetWindowTextLengthW, IsWindowVisible,
                IsZoomed, GWL_EXSTYLE, GWL_STYLE, LAYERED_WINDOW_ATTRIBUTES_FLAGS, LWA_ALPHA, WS_CAPTION, WS_EX_LAYERED, WS_EX_TOOLWINDOW,
                WS_THICKFRAME,
            },
        },
    },
};

use crate::dock;

const LOOK_EVERY: Duration = Duration::from_millis(250); // it takes two looks in a row to go out of sight
const LOOK_AGAIN: Duration = Duration::from_millis(33); // and one to be back, so out of sight it looks often

/// The part of `a` that lies in `b`, if any.
fn overlap(a: RECT, b: RECT) -> Option<RECT> {
    let r = RECT {
        left: a.left.max(b.left),
        top: a.top.max(b.top),
        right: a.right.min(b.right),
        bottom: a.bottom.min(b.bottom),
    };
    (r.left < r.right && r.top < r.bottom).then_some(r)
}

/// Whether a maximized window at `over` hides all of `mine`. Such a window ends at the taskbar, so only what lies in the
/// screens' work areas counts. Off every screen nothing hides it: rare, and it just keeps drawing.
fn hides(over: RECT, mine: RECT, areas: &[RECT]) -> bool {
    let mut parts = areas.iter().filter_map(|area| overlap(mine, *area)).peekable();
    parts.peek().is_some() && parts.all(|part| overlap(part, over) == Some(part))
}

struct Look {
    own: HWND,
    maximized: Vec<RECT>,
}

/// One window, front to back: notes the maximized ones you can't see through, and stops at our own.
// shortcut: a maximized window that draws its own see-through parts (a glassy terminal) counts as solid, and the goo
// behind it moves once a second; leave such windows out by class name if that ever shows.
unsafe extern "system" fn note(hwnd: HWND, look: LPARAM) -> BOOL {
    let look = &mut *(look.0 as *mut Look);
    if hwnd == look.own {
        return false.into();
    }
    if IsZoomed(hwnd).as_bool() && IsWindowVisible(hwnd).as_bool() && solid(hwnd) && !cloaked(hwnd) {
        let mut at = RECT::default();
        if GetWindowRect(hwnd, &mut at).is_ok() {
            look.maximized.push(at);
        }
    }
    true.into()
}

/// Nothing shows through it. A layered window can be see-through, but Electron apps (the Claude app) are layered at full
/// strength.
pub unsafe fn solid(hwnd: HWND) -> bool {
    if GetWindowLongW(hwnd, GWL_EXSTYLE) as u32 & WS_EX_LAYERED.0 == 0 {
        return true;
    }
    let (mut alpha, mut flags) = (0u8, LAYERED_WINDOW_ATTRIBUTES_FLAGS::default());
    GetLayeredWindowAttributes(hwnd, None, Some(&mut alpha), Some(&mut flags)).is_ok() && flags == LWA_ALPHA && alpha == u8::MAX
}

/// Windows calls a window visible that it does not show: one on another virtual desktop, or a store app put to sleep.
pub unsafe fn cloaked(hwnd: HWND) -> bool {
    let mut why = 0u32;
    let size = std::mem::size_of_val(&why) as u32;
    DwmGetWindowAttribute(hwnd, DWMWA_CLOAKED, (&raw mut why).cast::<c_void>(), size).is_ok() && why != 0
}

/// An app's own window as you know them: on the screen, with a frame and a title.
pub unsafe fn ordinary(hwnd: HWND) -> bool {
    let (style, ex) = (GetWindowLongW(hwnd, GWL_STYLE) as u32, GetWindowLongW(hwnd, GWL_EXSTYLE) as u32);
    IsWindowVisible(hwnd).as_bool() && style & (WS_CAPTION.0 | WS_THICKFRAME.0) != 0 && ex & WS_EX_TOOLWINDOW.0 == 0 && GetWindowTextLengthW(hwnd) > 0 && !cloaked(hwnd)
}

/// The name of a window's kind; empty for one that is gone.
pub unsafe fn class_name(hwnd: HWND) -> String {
    let mut name = [0u16; 32];
    let len = GetClassNameW(hwnd, &mut name).max(0) as usize;
    String::from_utf16_lossy(&name[..len])
}

/// Where the maximized windows in front of ours are.
fn maximized_above(own: HWND) -> Vec<RECT> {
    let mut look = Look { own, maximized: Vec::new() };
    // SAFETY: `note` gets a pointer to `look` and runs only during this call. The error just says it stopped at ours.
    let _ = unsafe { EnumWindows(Some(note), LPARAM(&raw mut look as isize)) };
    look.maximized
}

fn covered(win: &WebviewWindow, own: HWND) -> bool {
    let (maximized, mut mine) = (maximized_above(own), RECT::default());
    // SAFETY: own is this app's own live window; the call only fills the rectangle.
    if maximized.is_empty() || unsafe { GetWindowRect(own, &mut mine) }.is_err() {
        return false;
    }
    let screens = win.available_monitors().unwrap_or_default();
    let areas: Vec<RECT> = screens
        .iter()
        .map(|m| {
            let (at, size) = (m.work_area().position, m.work_area().size);
            RECT { left: at.x, top: at.y, right: at.x + size.width as i32, bottom: at.y + size.height as i32 }
        })
        .collect();
    maximized.iter().any(|over| hides(*over, mine, &areas))
}

fn unseen(win: &WebviewWindow) -> bool {
    if dock::hidden() {
        return false; // hidden by us for a fullscreen app: "busy" stops the page. Asked first: it is set before it hides
    }
    // SAFETY: takes no pointers; only reports the shell's notification state.
    let locked = unsafe { SHQueryUserNotificationState() }.is_ok_and(|s| s == QUNS_NOT_PRESENT);
    if locked || !win.is_visible().unwrap_or(true) {
        return true;
    }
    !dock::above() && win.hwnd().is_ok_and(|h| covered(win, HWND(h.0)))
}

/// Tells the page whether anybody can see it. Sent every time, not only on a change: the page may load after the first.
pub fn feed(win: WebviewWindow) {
    thread::spawn(move || {
        let (mut last, mut out) = (false, false);
        loop {
            thread::sleep(if out { LOOK_AGAIN } else { LOOK_EVERY });
            let now = unseen(&win);
            (out, last) = (now && last, now);
            let _ = win.emit("unseen", out);
        }
    });
}

#[cfg(test)]
mod tests {
    use super::*;
    use windows::{
        core::w,
        Win32::{
            Foundation::COLORREF,
            UI::WindowsAndMessaging::{
                CreateWindowExW, DestroyWindow, SetLayeredWindowAttributes, WINDOW_EX_STYLE, WS_EX_TOOLWINDOW, WS_POPUP,
            },
        },
    };

    const fn rect(left: i32, top: i32, right: i32, bottom: i32) -> RECT {
        RECT { left, top, right, bottom }
    }
    const AREA: RECT = rect(0, 0, 1920, 1032); // a screen above its taskbar
    const FULL: RECT = rect(-9, -9, 1929, 1041); // a maximized window hangs over the edges a little
    const RIGHT: RECT = rect(1920, 0, 3840, 1032); // a second screen beside it

    #[test]
    fn a_maximized_window_hides_what_is_under_it() {
        assert!(hides(FULL, rect(1000, 300, 1750, 975), &[AREA]));
    }

    #[test]
    fn the_part_behind_the_taskbar_does_not_count() {
        assert!(hides(FULL, rect(1000, 500, 1750, 1175), &[AREA]));
    }

    #[test]
    fn a_maximized_window_on_the_other_screen_hides_nothing() {
        assert!(!hides(FULL, rect(2000, 300, 2750, 975), &[AREA, RIGHT]));
    }

    #[test]
    fn across_two_screens_one_covered_screen_is_not_enough() {
        assert!(!hides(FULL, rect(1600, 300, 2350, 975), &[AREA, RIGHT]));
    }

    #[test]
    fn off_every_screen_it_counts_as_seen() {
        assert!(!hides(FULL, rect(5000, 300, 5750, 975), &[AREA, RIGHT]));
        assert!(!hides(FULL, rect(1000, 300, 1750, 975), &[]));
    }

    /// A window that is never shown, layered at this strength (None: layered, but its strength never set).
    fn is_solid(style: WINDOW_EX_STYLE, alpha: Option<u8>) -> bool {
        // SAFETY: the window is made, asked about and destroyed here, on one thread.
        unsafe {
            let win = CreateWindowExW(style, w!("Static"), w!(""), WS_POPUP, 0, 0, 9, 9, None, None, None, None).unwrap();
            if let Some(a) = alpha {
                SetLayeredWindowAttributes(win, COLORREF(0), a, LWA_ALPHA).unwrap();
            }
            let answer = solid(win);
            DestroyWindow(win).unwrap();
            answer
        }
    }

    #[test]
    fn a_layered_window_is_solid_only_at_full_strength() {
        assert!(is_solid(WS_EX_TOOLWINDOW, None));
        assert!(is_solid(WS_EX_LAYERED, Some(255))); // the Claude app's window
        assert!(!is_solid(WS_EX_LAYERED, Some(200)));
        assert!(!is_solid(WS_EX_LAYERED, None)); // it may paint its own see-through parts
    }

    #[test]
    fn finds_only_real_rectangles_on_this_desktop() {
        let found = maximized_above(HWND::default()); // no window of ours to stop at: it looks at all of them
        println!("maximized now: {found:?}");
        assert!(found.iter().all(|r| r.left < r.right && r.top < r.bottom));
    }
}
