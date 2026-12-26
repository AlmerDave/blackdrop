// The edge dock's Windows side: the layer above the apps, the saved spot, whether its place on the desktop is covered
// (place.rs asks), and staying out of fullscreen. What it looks like and when it moves is the page's business (ui/dock.js).
use std::{
    fs,
    io::ErrorKind,
    path::PathBuf,
    sync::{
        atomic::{AtomicBool, Ordering},
        Mutex,
    },
    thread,
    time::Duration,
};

use serde::{Deserialize, Serialize};
use tauri::{Emitter, WebviewWindow};
use windows::Win32::{
    Foundation::{HWND, POINT},
    UI::{
        Input::KeyboardAndMouse::{GetAsyncKeyState, VK_LBUTTON, VK_RBUTTON},
        WindowsAndMessaging::{
            GetAncestor, GetSystemMetrics, GetWindow, GetWindowLongW, SetWindowPos, ShowWindow, WindowFromPoint, GA_ROOT,
            GWL_EXSTYLE, GW_HWNDPREV, HWND_TOPMOST, SM_SWAPBUTTON, SWP_NOACTIVATE, SWP_NOMOVE, SWP_NOOWNERZORDER, SWP_NOSIZE, SW_HIDE,
            SW_SHOWNOACTIVATE, WS_EX_TOPMOST,
        },
    },
};

use crate::{exe_dir, in_front, seen::class_name, CARRIED, HEIGHT, WIDTH};

const BEAT_EVERY: Duration = Duration::from_secs(2);
const BURIED_CHECKS: u32 = 3; // 4 to 6 seconds before the floating ball comes up again

/// Where the window lives on the desktop, in physical pixels.
#[derive(Clone, Copy, Debug, PartialEq, Serialize, Deserialize)]
pub struct Place {
    pub x: i32,
    pub y: i32,
}

#[derive(Clone, Copy, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Edge {
    Top,
    Bottom,
    Left,
    Right,
}

#[derive(Clone, Copy, Debug, PartialEq, Serialize, Deserialize)]
pub struct Spot {
    edge: Edge,
    x: i32,
    y: i32,
}

/// The spot picked by hand last, and whether it is there now.
#[derive(Clone, Copy, Debug, PartialEq, Serialize)]
pub struct Saved {
    #[serde(flatten)]
    spot: Spot,
    docked: bool,
}

/// Its place on the desktop while it is on an edge or on a window.
static HOME: Mutex<Option<Place>> = Mutex::new(None);
/// Hidden by us for a fullscreen app, not by the tray.
static HIDDEN: AtomicBool = AtomicBool::new(false);
/// It belongs above the apps: on an edge, or kept in front from the right-click menu.
static ABOVE: AtomicBool = AtomicBool::new(false);

fn home() -> Option<Place> {
    *HOME.lock().unwrap_or_else(|e| e.into_inner())
}

pub fn docked() -> bool {
    home().is_some()
}

pub fn hidden() -> bool {
    HIDDEN.load(Ordering::Relaxed)
}

pub fn above() -> bool {
    ABOVE.load(Ordering::Relaxed)
}

fn spot_file() -> PathBuf {
    exe_dir().join("blackdrop-dock.txt")
}

fn parse_saved(text: &str) -> Option<Saved> {
    let mut parts = text.trim().split(',').map(str::trim);
    let edge = match parts.next()? {
        "top" => Edge::Top,
        "bottom" => Edge::Bottom,
        "left" => Edge::Left,
        "right" => Edge::Right,
        _ => return None,
    };
    let (x, y) = (parts.next()?.parse().ok()?, parts.next()?.parse().ok()?);
    let docked = match parts.next()? {
        "docked" => true,
        "home" => false,
        _ => return None,
    };
    parts.next().is_none().then_some(Saved { spot: Spot { edge, x, y }, docked })
}

fn format_saved(s: &Saved) -> String {
    let edge = match s.spot.edge {
        Edge::Top => "top",
        Edge::Bottom => "bottom",
        Edge::Left => "left",
        Edge::Right => "right",
    };
    format!("{edge},{},{},{}", s.spot.x, s.spot.y, if s.docked { "docked" } else { "home" })
}

/// The desktop owns this window (main.rs) and cannot be raised, so Windows drops the library's request, which asks for
/// both. This one leaves the owner out.
fn raise(window: &WebviewWindow) -> Result<(), String> {
    let hwnd = HWND(window.hwnd().map_err(|e| e.to_string())?.0);
    let flags = SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE | SWP_NOOWNERZORDER;
    // SAFETY: hwnd is this app's own live window.
    unsafe { SetWindowPos(hwnd, Some(HWND_TOPMOST), 0, 0, 0, 0, flags) }.map_err(|e| e.to_string())
}

/// A click on the desktop sends the desktop to the back, and with it the windows it owns: this one comes up again.
pub fn stay_above(window: &WebviewWindow) {
    let fell = |w: &WebviewWindow| {
        // SAFETY: only reads the style of this app's own live window.
        above() && w.hwnd().is_ok_and(|h| unsafe { GetWindowLongW(HWND(h.0), GWL_EXSTYLE) } as u32 & WS_EX_TOPMOST.0 == 0)
    };
    if fell(window) {
        let w = window.clone();
        // Asked again on the main thread, where set_layer runs: it may just have been sent to the back on purpose.
        let _ = window.run_on_main_thread(move || if fell(&w) { let _ = raise(&w); });
    }
}

/// Above the apps, or below them all.
pub fn set_layer(window: &WebviewWindow, above: bool) -> Result<(), String> {
    let text = |e: tauri::Error| e.to_string();
    ABOVE.store(above, Ordering::Relaxed);
    if !above {
        crate::KEYS.store(false, Ordering::Relaxed); // down there it never takes them, and so has its owner
    }
    crate::stick_to_desktop(window); // first: at the bottom without the desktop as its owner, it would be behind the wallpaper
    // The old layer goes first: the window library forces a window that is still "bottom" back down.
    if above {
        window.set_always_on_bottom(false).map_err(text)?;
        window.set_always_on_top(true).map_err(text)?;
    } else {
        window.set_always_on_top(false).map_err(text)?;
        window.set_always_on_bottom(true).map_err(text)?;
    }
    if above { raise(window) } else { Ok(()) }
}

/// On an edge or on a window (pet.rs): above the apps, and only with `focus` able to take the keyboard. Off it: back to
/// its own layer. `home` is where it lives on the desktop: dragging it to the edge has just overwritten that in the
/// position file.
#[tauri::command]
pub fn dock_layer(window: WebviewWindow, on: bool, home: Option<Place>, focus: Option<bool>) -> Result<(), String> {
    let text = |e: tauri::Error| e.to_string();
    crate::set_keys(&window, focus == Some(true)).map_err(text)?; // before the layer: see stick_to_desktop
    set_layer(&window, on || in_front())?;
    let here = window.outer_position().map_err(text)?;
    let place = home.unwrap_or(Place { x: here.x, y: here.y });
    *HOME.lock().unwrap_or_else(|e| e.into_inner()) = on.then_some(place);
    if on {
        CARRIED.store(false, Ordering::Relaxed); // it clings while still in the hand. After HOME: that place is saved, not this one
    }
    crate::save_position(place.x, place.y).map_err(|e| e.to_string())
}

/// Keeps the spot picked by hand; none forgets it.
#[tauri::command]
pub fn dock_spot(spot: Option<Spot>, docked: bool) -> Result<(), String> {
    match spot {
        Some(spot) => fs::write(spot_file(), format_saved(&Saved { spot, docked })),
        None => fs::remove_file(spot_file()).or_else(|e| if e.kind() == ErrorKind::NotFound { Ok(()) } else { Err(e) }),
    }
    .map_err(|e| e.to_string())
}

#[tauri::command]
pub fn dock_saved() -> Option<Saved> {
    parse_saved(&fs::read_to_string(spot_file()).ok()?)
}

/// Whether the main mouse button is down, or was since the last time this was asked.
pub fn button_down() -> bool {
    // SAFETY: both calls only read the state of the mouse.
    unsafe {
        let key = if GetSystemMetrics(SM_SWAPBUTTON) != 0 { VK_RBUTTON } else { VK_LBUTTON };
        GetAsyncKeyState(key.0.into()) != 0
    }
}

/// Above everything, a fullscreen app has to hide it. Shown again without taking the focus.
pub fn keep_out_of_fullscreen(win: &WebviewWindow, busy: bool) {
    let Ok(hwnd) = win.hwnd() else { return };
    let hide = busy && above() && !hidden() && win.is_visible().unwrap_or(false);
    if !hide && (busy || !hidden()) {
        return;
    }
    // Set before hiding and cleared after showing: a click-through change in between would pop the window up.
    if hide {
        HIDDEN.store(true, Ordering::Relaxed);
    }
    // SAFETY: hwnd is this app's own live window.
    let _ = unsafe { ShowWindow(HWND(hwnd.0), if hide { SW_HIDE } else { SW_SHOWNOACTIVATE }) };
    if !hide {
        HIDDEN.store(false, Ordering::Relaxed);
    }
}

/// The window at this point and the name of its kind. None on a locked PC.
fn window_at(x: i32, y: i32) -> Option<(HWND, String)> {
    // SAFETY: plain queries about whichever window is there; a window that has just closed gives an empty name.
    unsafe {
        let hit = WindowFromPoint(POINT { x, y });
        if hit.is_invalid() {
            return None;
        }
        let root = GetAncestor(hit, GA_ROOT);
        Some((root, class_name(root)))
    }
}

/// Whether an app's window lies over this point. The desktop itself and Blackdrop do not count.
fn covered_at(x: i32, y: i32, own: isize) -> Option<bool> {
    let (there, name) = window_at(x, y)?;
    Some(there.0 as isize != own && name != "Progman" && name != "WorkerW")
}

/// Whether another window lies in front of ours at this point. Ours is always on top, so that one is too. A menu
/// (#32768) may: it is gone by itself, and our own right-click menu opens right there.
fn buried(own: HWND, x: i32, y: i32) -> bool {
    let Some((there, name)) = window_at(x, y) else { return false };
    // SAFETY: only walks the windows in front of ours; Windows checks the handles itself.
    let in_front_of = |w: &HWND| unsafe { GetWindow(*w, GW_HWNDPREV) }.ok();
    name != "#32768" && std::iter::successors(in_front_of(&own), in_front_of).any(|w| w == there)
}

/// The middle of the window when it is there: where the ball is.
fn middle(place: Place, scale: f64) -> (i32, i32) {
    let half = |size: f64| (size * scale / 2.0) as i32;
    (place.x + half(WIDTH), place.y + half(HEIGHT))
}

/// Whether an app's window lies over its place on the desktop, wherever it is now.
pub fn home_covered(win: &WebviewWindow) -> bool {
    let (Ok(here), Ok(scale), Ok(own)) = (win.outer_position(), win.scale_factor(), win.hwnd()) else { return false };
    let (x, y) = middle(home().unwrap_or(Place { x: here.x, y: here.y }), scale);
    covered_at(x, y, own.0 as isize) == Some(true)
}

/// The page's chores (dockTick and petTick in ui/), every 2 seconds: it may not be drawing behind an app. Floating, it
/// comes up again when another window that stays on top has come over it.
pub fn feed_beat(win: WebviewWindow) {
    thread::spawn(move || {
        let mut under = 0;
        loop {
            thread::sleep(BEAT_EVERY);
            if !win.is_visible().unwrap_or(false) {
                continue; // hidden, it does not move by itself
            }
            let (Ok(here), Ok(scale), Ok(own)) = (win.outer_position(), win.scale_factor(), win.hwnd()) else { continue };
            let (x, y) = middle(Place { x: here.x, y: here.y }, scale);
            let floats = || in_front() && !docked();
            under = if floats() && buried(HWND(own.0), x, y) { under + 1 } else { 0 };
            if under >= BURIED_CHECKS {
                under = 0;
                let w = win.clone();
                let _ = win.run_on_main_thread(move || if floats() { let _ = raise(&w); });
            }
            let _ = win.emit("beat", ());
        }
    });
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reads_the_saved_spot() {
        let top = Saved { spot: Spot { edge: Edge::Top, x: 812, y: 0 }, docked: true };
        assert_eq!(parse_saved("top,812,0,docked"), Some(top));
        let left = Saved { spot: Spot { edge: Edge::Left, x: 0, y: 400 }, docked: false };
        assert_eq!(parse_saved(" left, 0, 400 , home\n"), Some(left));
        for s in [top, left] {
            assert_eq!(parse_saved(&format_saved(&s)), Some(s));
        }
    }

    #[test]
    fn ignores_a_broken_spot_file() {
        for text in ["", "up,1,2,docked", "top,a,0,docked", "top,1,2", "top,1,2,maybe", "top,1,2,docked,3"] {
            assert_eq!(parse_saved(text), None, "{text}");
        }
    }

    /// Always-on-top windows, 40 px wide, far off the screens: one made later lies in front of those made before.
    #[test]
    fn a_window_in_front_of_ours_buries_it_only_where_it_lies() {
        use windows::{
            core::w,
            Win32::UI::WindowsAndMessaging::{
                CreateWindowExW, DestroyWindow, WS_EX_NOACTIVATE, WS_EX_TOOLWINDOW, WS_POPUP, WS_VISIBLE,
            },
        };
        let make = |class, x| {
            let style = WS_EX_TOPMOST | WS_EX_TOOLWINDOW | WS_EX_NOACTIVATE;
            // SAFETY: made, asked about and destroyed here, on one thread.
            unsafe { CreateWindowExW(style, class, w!(""), WS_POPUP | WS_VISIBLE, x, 9000, 40, 40, None, None, None, None) }.unwrap()
        };
        let (ours, other, menu) = (make(w!("Button"), 9000), make(w!("Button"), 9020), make(w!("#32768"), 8980));
        let answers = [buried(ours, 9030, 9020), buried(other, 9030, 9020), buried(ours, 9500, 9020), buried(ours, 9010, 9020)];
        for made in [ours, other, menu] {
            // SAFETY: ours to destroy.
            unsafe { DestroyWindow(made) }.unwrap();
        }
        assert_eq!(answers, [true, false, false, false]); // the last one: a menu lies there, soon gone by itself
    }
}
