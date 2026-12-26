// Where you are: in an app or at the desktop. The page turns the blob into an island or the widget by it (ui/island.js).
// And giving the front back to the window you were in.
use std::{
    sync::atomic::Ordering,
    thread,
    time::{Duration, Instant},
};

use serde::Serialize;
use tauri::{Emitter, WebviewWindow};
use windows::{
    core::{w, BOOL},
    Win32::{
        Foundation::{HWND, LPARAM},
        UI::WindowsAndMessaging::{
            EnumWindows, FindWindowW, GetForegroundWindow, GetWindowThreadProcessId, IsIconic, IsWindowVisible, SetForegroundWindow,
        },
    },
};

use crate::{
    dock,
    seen::{class_name, ordinary},
    summon::OPENED,
};

const LOOK_EVERY: Duration = Duration::from_millis(250);
const LOOKS: u32 = 4; // in a row, so a second: switching windows fast changes nothing
const GIVE_BACK: Duration = Duration::from_millis(300); // in front this long: a click or a key press of its own is through
const OPENING: Duration = Duration::from_secs(10); // what the search opened has not come: it may never, as one that starts in the tray

#[derive(Clone, Copy, Debug, PartialEq, Serialize)]
#[serde(rename_all = "lowercase")]
enum Where {
    App,
    Desk,
}

/// What has the keyboard: the desktop, another program's ordinary window, or something that says nothing about where you
/// are, such as the taskbar, Start, Alt+Tab, our own windows or nothing at all.
#[derive(Clone, Copy)]
enum Front {
    Desktop,
    App,
    Other,
}

fn in_front() -> HWND {
    // SAFETY: only asks which window it is.
    unsafe { GetForegroundWindow() }
}

fn kind(hwnd: HWND) -> Front {
    // SAFETY: plain questions about whichever window is there; one that has just closed gives empty answers.
    unsafe {
        match class_name(hwnd).as_str() {
            "Progman" | "WorkerW" => Front::Desktop,
            _ if !is_ours(hwnd) && ordinary(hwnd) => Front::App,
            _ => Front::Other,
        }
    }
}

unsafe fn is_ours(hwnd: HWND) -> bool {
    let mut pid = 0;
    GetWindowThreadProcessId(hwnd, Some(&mut pid));
    pid == std::process::id()
}

/// Stops at the first window of another program that is open and not minimized.
unsafe extern "system" fn note(hwnd: HWND, found: LPARAM) -> BOOL {
    let open = ordinary(hwnd) && !IsIconic(hwnd).as_bool() && !is_ours(hwnd);
    if open {
        *(found.0 as *mut bool) = true;
    }
    (!open).into()
}

fn any_open() -> bool {
    let mut found = false;
    // SAFETY: `note` gets a pointer to `found` and runs only during this call. The error just says it stopped at one.
    let _ = unsafe { EnumWindows(Some(note), LPARAM(&raw mut found as isize)) };
    found
}

/// The window with the wallpaper and the icons.
pub fn desktop() -> HWND {
    // SAFETY: only looks it up.
    unsafe { FindWindowW(w!("Progman"), None) }.unwrap_or_default()
}

/// The window you were in before ours came in front. That happens without the keyboard being meant for it: by a click at
/// the desktop, which owns it and so shares its focus, and by `clear_way`. Left there, Win+D would do nothing any more and
/// what you type would go nowhere.
#[derive(Default)]
pub struct Behind {
    last: isize,
    since: Option<Instant>,
    asked: bool,
}

impl Behind {
    /// Asked with every look at the mouse. `down`: its button is, so ours is still being used.
    pub fn step(&mut self, own: HWND, down: bool) {
        let now = in_front();
        if now != own {
            if !matches!(kind(now), Front::Other) {
                self.last = now.0 as isize;
            }
            (self.since, self.asked) = (None, false);
            OPENED.store(false, Ordering::Relaxed);
            return;
        }
        if crate::KEYS.load(Ordering::Relaxed) {
            self.since = None;
            return;
        }
        let since = *self.since.get_or_insert_with(Instant::now);
        let wait = if OPENED.load(Ordering::Relaxed) { OPENING } else { GIVE_BACK };
        if down || self.asked || since.elapsed() < wait {
            return;
        }
        self.asked = true; // once: refused, it would only make the taskbar blink
        give_front(HWND(self.last as *mut _));
    }
}

/// To this window if it is still open, else to the desktop.
pub fn give_front(to: HWND) {
    // SAFETY: Windows checks the handle itself: the window may be gone by now.
    unsafe {
        let open = IsWindowVisible(to).as_bool() && !IsIconic(to).as_bool();
        let _ = SetForegroundWindow(if open { to } else { desktop() });
    }
}

/// None: neither, so nothing changes. At the desktop with a window over the widget's place it would fall behind that one.
fn judge(front: Front, any_open: impl Fn() -> bool, home_covered: impl Fn() -> bool) -> Option<Where> {
    match front {
        Front::App => Some(Where::App),
        Front::Other if any_open() => None,
        _ => (!home_covered()).then_some(Where::Desk),
    }
}

/// Believes an answer once it has come several looks in a row.
#[derive(Default)]
struct Settle {
    sure: Option<Where>,
    maybe: Option<Where>,
    run: u32,
}

impl Settle {
    fn step(&mut self, now: Option<Where>) -> Option<Where> {
        self.run = if now == self.maybe { self.run + 1 } else { 1 };
        self.maybe = now;
        if self.run >= LOOKS {
            self.sure = now.or(self.sure);
        }
        self.sure
    }
}

/// Sent every time, not only on a change: the page may load after the first.
pub fn feed(win: WebviewWindow) {
    thread::spawn(move || {
        let mut settle = Settle::default();
        loop {
            thread::sleep(LOOK_EVERY);
            if !win.is_visible().unwrap_or(false) {
                continue; // hidden, it does not move by itself
            }
            let _ = win.emit("where", settle.step(judge(kind(in_front()), any_open, || dock::home_covered(&win))));
        }
    });
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn an_app_the_desktop_or_neither() {
        let yes = || true;
        let no = || false;
        assert_eq!(judge(Front::App, yes, no), Some(Where::App));
        assert_eq!(judge(Front::App, yes, yes), Some(Where::App));
        assert_eq!(judge(Front::Desktop, yes, no), Some(Where::Desk)); // a click on the wallpaper beside a window
        assert_eq!(judge(Front::Desktop, yes, yes), None); // that window lies over its place
        assert_eq!(judge(Front::Other, yes, no), None); // Start or the taskbar, in an app
        assert_eq!(judge(Front::Other, no, no), Some(Where::Desk)); // everything minimized
    }

    #[test]
    fn it_takes_four_looks_in_a_row() {
        let (app, desk) = (Some(Where::App), Some(Where::Desk));
        let mut s = Settle::default();
        assert_eq!([app, app, app, app].map(|w| s.step(w)), [None, None, None, app]);
        assert_eq!([desk, desk, desk, app, desk].map(|w| s.step(w)), [app; 5]); // back too soon
        assert_eq!([None; 6].map(|w| s.step(w)), [app; 6]); // neither: it stays what it was
        assert_eq!([desk, desk, desk, desk].map(|w| s.step(w)), [app, app, app, desk]);
    }

    #[test]
    fn the_page_gets_the_words_it_knows() {
        let word = |w: Option<Where>| serde_json::to_string(&w).unwrap();
        assert_eq!([word(Some(Where::App)), word(Some(Where::Desk)), word(None)], ["\"app\"", "\"desk\"", "null"]);
    }
}
