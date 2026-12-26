// Blackdrop: a liquid goo desktop widget. This file owns the window, tray and the feeds
// the page needs (cursor, media, fullscreen); the goo itself lives in ui/.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod actions;
mod apps;
mod asleep;
mod audio;
mod controls;
mod dock;
mod media;
mod once;
mod pet;
mod place;
mod quiet;
mod seen;
mod settings;
mod summon;
mod updates;

use std::{
    fs, path::Path, path::PathBuf, sync::atomic::{AtomicBool, AtomicU8, Ordering}, thread, time::Duration,
};
use windows::{
    core::{w, HSTRING},
    Win32::{
        Foundation::{HWND, POINT},
        UI::WindowsAndMessaging::{
            AppendMenuW, CreatePopupMenu, CreateWindowExW, DestroyMenu, DestroyWindow, GetCursorPos, SetForegroundWindow,
            SetWindowPos, TrackPopupMenu, MF_CHECKED, MF_STRING, SWP_NOACTIVATE, SWP_NOSIZE, SWP_NOZORDER, TPM_RETURNCMD,
            WS_EX_TOOLWINDOW, WS_POPUP,
        },
    },
};
use tauri::{
    menu::{CheckMenuItem, Menu, MenuItem},
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
    AppHandle, Emitter, Manager, PhysicalPosition, WebviewUrl, WebviewWindow,
    WebviewWindowBuilder, WindowEvent, Wry,
};

const WIDTH: f64 = 600.0;
const HEIGHT: f64 = 540.0;
const CURSOR_EVERY: Duration = Duration::from_millis(33);
const CURSOR_PULLING: Duration = Duration::from_millis(7); // on an edge with the button down, the goo hangs on this
const CARRY_EVERY: Duration = Duration::from_millis(4); // more often than the screen draws, so a drag skips no frame
const MEDIA_EVERY: Duration = Duration::from_secs(1);
const FULLSCREEN_EVERY: Duration = Duration::from_secs(2);
const FULLSCREEN_ABOVE: Duration = Duration::from_millis(500); // it may lie above the fullscreen app: out of the way fast
const QUIET_EVERY: Duration = Duration::from_secs(1);
const AUDIO_RETRY: Duration = Duration::from_secs(2);
const ART_TRIES: u32 = 5; // a track with no cover stops being re-read after this many tries
const TRAY: &str = "tray";
const OFFSCREEN: i32 = -30000; // Windows parks minimized windows at -32000; never remember that spot

/// The page listens now: a cover sent before that was lost, and it is only sent when the song changes.
static SEND_ART: AtomicBool = AtomicBool::new(false);

/// Spotify is open: only then does the page show the sound.
static SPOTIFY: AtomicBool = AtomicBool::new(false);

/// In the hand: the window follows the mouse.
static CARRIED: AtomicBool = AtomicBool::new(false);

/// Small and floating above the apps (settings.rs), or big and behind them. Not known until the settings are read.
static FRONT: AtomicU8 = AtomicU8::new(2);

fn in_front() -> bool {
    FRONT.load(Ordering::Relaxed) == 1
}

/// It may take the keyboard: only for the search, and for the forms of the floating ball.
static KEYS: AtomicBool = AtomicBool::new(false);

/// It may talk (settings.rs). The tray's "Let it talk" tick shows it.
static TALKS: AtomicBool = AtomicBool::new(true);

struct TalkTick(CheckMenuItem<Wry>);

/// Everything the app writes lives next to the exe, so the folder stays portable.
fn exe_dir() -> PathBuf {
    std::env::current_exe()
        .ok()
        .and_then(|p| p.parent().map(Path::to_path_buf))
        .unwrap_or_else(|| PathBuf::from("."))
}

fn save_position(x: i32, y: i32) -> std::io::Result<()> {
    fs::write(exe_dir().join("blackdrop-position.txt"), format!("{x},{y}"))
}

fn parse_position(text: &str) -> Option<PhysicalPosition<i32>> {
    let (x, y) = text.trim().split_once(',')?;
    Some(PhysicalPosition::new(x.trim().parse().ok()?, y.trim().parse().ok()?))
}

/// Bottom-right corner of the main screen, clear of the taskbar. On an edge the page takes it off and home first, and
/// floating it glides there itself.
fn place_default(win: &WebviewWindow) -> tauri::Result<()> {
    let Some(m) = win.primary_monitor()? else { return Ok(()) };
    let (scale, pos, size) = (m.scale_factor(), m.position(), m.size());
    let x = pos.x + size.width as i32 - ((WIDTH + 24.0) * scale) as i32;
    let y = pos.y + size.height as i32 - ((HEIGHT + 64.0) * scale) as i32;
    if dock::docked() || in_front() {
        return win.emit("corner", (x, y));
    }
    win.set_position(PhysicalPosition::new(x, y))
}

/// Win+D hides every window except the desktop's own. Letting the desktop window (Progman) own
/// the widget makes Windows treat it as part of the desktop, so it stays put like a Rainmeter skin. Not above the
/// apps or while it takes the keyboard: an owned window shares the desktop's focus, so after a click on it Win+D would put
/// it in front in place of the desktop, and bring no windows back (at the desktop, `Behind` in place.rs sees to that).
// shortcut: if Explorer restarts, Progman is recreated and the widget is not re-owned; restart Blackdrop.
fn stick_to_desktop(win: &WebviewWindow) {
    use windows::Win32::UI::WindowsAndMessaging::{SetWindowLongPtrW, GWLP_HWNDPARENT};
    let Ok(hwnd) = win.hwnd() else { return };
    // SAFETY: sets the shell's desktop window as our own window's owner, or takes the owner away.
    unsafe {
        let part = !(in_front() || dock::above() || KEYS.load(Ordering::Relaxed));
        let owner = if part { place::desktop() } else { HWND::default() };
        SetWindowLongPtrW(HWND(hwnd.0), GWLP_HWNDPARENT, owner.0 as isize);
    }
}

fn fullscreen_app_running() -> bool {
    use windows::Win32::UI::Shell::{
        SHQueryUserNotificationState, QUNS_BUSY, QUNS_PRESENTATION_MODE,
        QUNS_RUNNING_D3D_FULL_SCREEN,
    };
    // SAFETY: takes no pointers; only reports the shell's notification state.
    match unsafe { SHQueryUserNotificationState() } {
        Ok(s) => s == QUNS_BUSY || s == QUNS_RUNNING_D3D_FULL_SCREEN || s == QUNS_PRESENTATION_MODE,
        Err(_) => false,
    }
}

#[tauri::command]
async fn media(cmd: String, position: Option<f64>) -> Result<(), String> {
    media::command(&cmd, position)
}

#[tauri::command]
fn send_art() {
    SEND_ART.store(true, Ordering::Relaxed);
}

fn cursor() -> windows::core::Result<POINT> {
    let mut at = POINT::default();
    // SAFETY: only fills the point it is handed.
    unsafe { GetCursorPos(&mut at) }.map(|()| at)
}

/// Moves the window with the mouse until the button comes up; (x, y) is where on the window it is held, in pixels.
/// Not Windows' own drag: let go, that one pushes a window down whose top is above the screen, and the top half of this
/// one is only air over the ball. Mouse and screens are read here, not through the library: that waits for the app's main
/// thread, twice a step, and halved the moves.
#[tauri::command]
fn carry(window: WebviewWindow, x: f64, y: f64) {
    if CARRIED.swap(true, Ordering::Relaxed) {
        return;
    }
    summon::clear_way(&window);
    thread::spawn(move || {
        let screens = window.available_monitors().unwrap_or_default();
        let hwnd = window.hwnd().map(|h| HWND(h.0));
        while CARRIED.load(Ordering::Relaxed) && dock::button_down() {
            if let (Ok(c), Ok(hwnd)) = (cursor(), &hwnd) {
                // Never onto the taskbar: behind it the ball would be lost.
                let on = |at: i32, start: i32, length: u32| (start..start + length as i32).contains(&at);
                let screen = screens.iter().find(|m| {
                    on(c.x, m.position().x, m.size().width) && on(c.y, m.position().y, m.size().height)
                });
                let low = screen.map_or(i32::MAX, |m| m.work_area().position.y + m.work_area().size.height as i32 - 1);
                let (left, top) = (c.x - x.round() as i32, c.y.min(low) - y.round() as i32);
                // SAFETY: hwnd is this app's own live window. Returns once it has moved, so steps never pile up.
                let _ = unsafe { SetWindowPos(*hwnd, None, left, top, 0, 0, SWP_NOSIZE | SWP_NOZORDER | SWP_NOACTIVATE) };
            }
            thread::sleep(CARRY_EVERY);
        }
        CARRIED.store(false, Ordering::Relaxed);
        let place = window.outer_position(); // asked first: this waits for an edge that has just caught it
        if let (Ok(p), false) = (place, dock::docked()) {
            let _ = save_position(p.x, p.y);
        }
    });
}

/// Opens a menu at the mouse and waits: the line picked, counted from 1, or 0. `ticked` is the line with a tick, or 0.
/// It gets a window of its own, because on the app's thread the page sometimes took the click meant for the menu
/// (3 in 60) and the feeds stood still meanwhile.
fn pick_line(lines: &[&str], ticked: usize) -> windows::core::Result<i32> {
    let at = cursor()?;
    // SAFETY: the window and the menu are made, used and destroyed here, on one thread.
    unsafe {
        let menu = CreatePopupMenu()?;
        for (i, line) in lines.iter().enumerate() {
            AppendMenuW(menu, if i + 1 == ticked { MF_STRING | MF_CHECKED } else { MF_STRING }, i + 1, &HSTRING::from(*line))?;
        }
        let owner = CreateWindowExW(WS_EX_TOOLWINDOW, w!("Static"), w!(""), WS_POPUP, 0, 0, 0, 0, None, None, None, None)?;
        let _ = SetForegroundWindow(owner); // without it a click elsewhere leaves the menu open
        let picked = TrackPopupMenu(menu, TPM_RETURNCMD, at.x, at.y, None, owner, None).0;
        let _ = DestroyWindow(owner);
        let _ = DestroyMenu(menu);
        Ok(picked)
    }
}

/// The right-click menu. Answers once it is closed.
#[tauri::command]
async fn right_click(window: WebviewWindow, mimic: bool, climb: Option<String>) -> Result<(), String> {
    let layer = if in_front() { "Stay behind the apps" } else { "Float above the apps" };
    // The first line changes the layer, the others tell the page.
    let events: Vec<_> = [mimic.then_some("mimic"), climb.is_some().then_some("climb")].into_iter().flatten().collect();
    let open = move || {
        let lines = [Some(layer), mimic.then_some("Copy a desktop icon"), climb.as_deref()];
        pick_line(&lines.into_iter().flatten().collect::<Vec<_>>(), 0)
    };
    let picked = tauri::async_runtime::spawn_blocking(open).await.map_err(|e| e.to_string())?;
    let win = window.clone();
    match picked.map_err(|e| e.to_string())? {
        0 => Ok(()),
        1 => {
            settings::float(win.app_handle(), !in_front());
            Ok(())
        }
        n => events.get(n as usize - 2).map_or(Ok(()), |event| window.emit(event, ())),
    }
    .map_err(|e| e.to_string())
}

/// Lets clicks fall through to the desktop everywhere except the goo.
#[tauri::command]
fn set_click_through(window: WebviewWindow, on: bool) -> Result<(), String> {
    use windows::Win32::{
        Foundation::{COLORREF, HWND},
        UI::WindowsAndMessaging::{SetLayeredWindowAttributes, LWA_ALPHA},
    };
    if dock::hidden() {
        return Ok(()); // any change of it would show the window again, over a fullscreen app
    }
    window.set_ignore_cursor_events(on).map_err(|e| e.to_string())?;
    if !on {
        return Ok(());
    }
    // Click-through marks the window "layered" but never gives it an alpha, and Windows does
    // not draw a layered window until it has one: the widget would vanish. Queued on the main
    // thread so it lands after the style change above.
    let hwnd = window.hwnd().map_err(|e| e.to_string())?.0 as isize;
    window
        .run_on_main_thread(move || {
            // SAFETY: hwnd is this app's own live window; the call only sets its constant alpha.
            let set = unsafe { SetLayeredWindowAttributes(HWND(hwnd as *mut _), COLORREF(0), 255, LWA_ALPHA) };
            if let Err(e) = set {
                eprintln!("[blackdrop] could not keep the click-through window visible: {e}");
            }
        })
        .map_err(|e| e.to_string())
}

/// Cursor position relative to the widget, in CSS pixels, even while clicks pass through it; whether the mouse button
/// is down; and the cursor's place on the screen, in physical pixels, for the edge dock.
fn feed_cursor(win: WebviewWindow) {
    let (mut down, mut behind) = (false, place::Behind::default());
    thread::spawn(move || loop {
        thread::sleep(if down && dock::docked() { CURSOR_PULLING } else { CURSOR_EVERY });
        let (Ok(c), Ok(p), Ok(s)) = (win.cursor_position(), win.outer_position(), win.scale_factor())
        else {
            continue;
        };
        dock::stay_above(&win);
        down = dock::button_down();
        if let Ok(own) = win.hwnd() {
            behind.step(HWND(own.0), down);
        }
        let _ = win.emit("cursor", ((c.x - p.x as f64) / s, (c.y - p.y as f64) / s, down, c.x, c.y));
    });
}

fn feed_media(win: WebviewWindow) {
    thread::spawn(move || {
        let mgr = loop {
            match media::manager() {
                Ok(m) => break m,
                Err(_) => thread::sleep(Duration::from_secs(5)),
            }
        };
        let (mut art_for, mut tries) = (String::new(), 0);
        loop {
            let session = media::pick(&mgr);
            SPOTIFY.store(session.is_some(), Ordering::Relaxed); // open, not playing: the bars must move the moment it plays
            let track = session.as_ref().and_then(|s| media::track(s).ok());
            if SEND_ART.swap(false, Ordering::Relaxed) {
                (art_for, tries) = (String::new(), 0);
            }
            let key = track.as_ref().map(|t| format!("{}\n{}", t.title, t.artist)).unwrap_or_default();
            if key != art_for {
                let art = session.as_ref().and_then(|s| media::art(s).ok()).unwrap_or_default();
                // Spotify sometimes sends the cover a moment after the title; retry a few times, then accept none.
                tries += 1;
                if !art.is_empty() || key.is_empty() || tries >= ART_TRIES {
                    art_for = key;
                    tries = 0;
                }
                let _ = win.emit("art", art);
            }
            let _ = win.emit("media", &track);
            thread::sleep(MEDIA_EVERY);
        }
    });
}

fn feed_fullscreen(win: WebviewWindow) {
    thread::spawn(move || {
        let mut last = false;
        loop {
            let full = fullscreen_app_running();
            dock::keep_out_of_fullscreen(&win, full); // before the page hears of it, so it finds its window back
            let busy = full && (settings::pauses() || dock::hidden()); // hidden, there is nothing to see: it stands still either way
            if busy != last {
                last = busy;
                let _ = win.emit("busy", busy);
            }
            thread::sleep(if dock::above() { FULLSCREEN_ABOVE } else { FULLSCREEN_EVERY });
        }
    });
}

/// Live frequency bands of whatever is playing; restarts capture when the speakers change.
fn feed_audio(win: WebviewWindow) {
    thread::spawn(move || loop {
        let send = |b| if SPOTIFY.load(Ordering::Relaxed) { let _ = win.emit("bands", b); };
        if let Err(e) = audio::run(send) {
            eprintln!("[blackdrop] audio capture stopped, retrying: {e}");
        }
        thread::sleep(AUDIO_RETRY);
    });
}

/// Tells the page when to keep its voice down. Sent every time, not only on a change: the page may load after the first.
fn feed_quiet(win: WebviewWindow) {
    thread::spawn(move || loop {
        let _ = win.emit("quiet", !TALKS.load(Ordering::Relaxed) || !win.is_visible().unwrap_or(true) || fullscreen_app_running() || quiet::keep_quiet());
        thread::sleep(QUIET_EVERY);
    });
}

fn set_talks(app: &AppHandle, on: bool) {
    TALKS.store(on, Ordering::Relaxed);
    if let Some(TalkTick(tick)) = app.try_state().as_deref() {
        let _ = tick.set_checked(on);
    }
}

fn set_front(app: &AppHandle, on: bool) {
    let Some(win) = app.get_webview_window("main") else { return };
    if FRONT.swap(on.into(), Ordering::Relaxed) == u8::from(on) {
        return;
    }
    let w = win.clone();
    let _ = win.run_on_main_thread(move || {
        if let Err(e) = dock::set_layer(&w, in_front() || dock::docked()) {
            eprintln!("[blackdrop] could not change the layer: {e}");
        }
    });
}

/// It floats and has come to rest at the side: there it starts the next time.
#[tauri::command]
fn keep_place(window: WebviewWindow) -> Result<(), String> {
    let p = window.outer_position().map_err(|e| e.to_string())?;
    save_position(p.x, p.y).map_err(|e| e.to_string())
}

fn set_keys(win: &WebviewWindow, on: bool) -> tauri::Result<()> {
    KEYS.store(on, Ordering::Relaxed);
    stick_to_desktop(win);
    win.set_focusable(on)
}

/// Whether a click on it may take the keyboard from the app you are in.
#[tauri::command]
fn take_keys(window: WebviewWindow, on: bool) -> Result<(), String> {
    set_keys(&window, on).map_err(|e| e.to_string())
}

fn build_tray(app: &AppHandle) -> tauri::Result<()> {
    let panel = MenuItem::with_id(app, "panel", "Control panel", true, None::<&str>)?;
    let toggle = MenuItem::with_id(app, "toggle", "Hide / show", true, None::<&str>)?;
    let reset = MenuItem::with_id(app, "reset", "Move back to the corner", true, None::<&str>)?;
    let talk = CheckMenuItem::with_id(app, "talk", "Let it talk", true, TALKS.load(Ordering::Relaxed), None::<&str>)?;
    let game = MenuItem::with_id(app, "game", "Game mode", true, None::<&str>)?;
    let quit = MenuItem::with_id(app, "quit", "Quit Blackdrop", true, None::<&str>)?;
    let menu = Menu::with_items(app, &[&panel, &toggle, &reset, &talk, &game, &quit])?;
    app.manage(TalkTick(talk));
    let mut tray = TrayIconBuilder::with_id(TRAY).tooltip("Blackdrop (Alt+Space to search)").menu(&menu).on_menu_event(
        |app, event| {
            let Some(win) = app.get_webview_window("main") else { return };
            match event.id.as_ref() {
                "panel" => controls::open(app),
                "toggle" if win.is_visible().unwrap_or(true) => drop(win.hide()),
                "toggle" => drop(win.show()),
                "reset" => drop(place_default(&win)),
                "talk" => settings::talk(app, !TALKS.load(Ordering::Relaxed)),
                "game" => if let Err(e) = asleep::game_mode(app.clone()) { eprintln!("[blackdrop] {e}") },
                "quit" => app.exit(0),
                _ => {}
            }
        },
    );
    // A left click opens the panel, a right click the menu.
    tray = tray.show_menu_on_left_click(false).on_tray_icon_event(|tray, event| {
        if let TrayIconEvent::Click { button: MouseButton::Left, button_state: MouseButtonState::Up, .. } = event {
            controls::open(tray.app_handle());
        }
    });
    if let Some(icon) = app.default_window_icon() {
        tray = tray.icon(icon.clone());
    }
    tray.build(app)?;
    Ok(())
}

fn main() {
    let how = std::env::args().nth(1).unwrap_or_default();
    if how == asleep::ASLEEP {
        return asleep::run();
    }
    let woken = how == asleep::WOKEN;
    let bell = match if woken { once::next() } else { once::here() } {
        Ok(None) => return,
        Ok(bell) => bell,
        Err(e) => {
            eprintln!("[blackdrop] could not check whether another one runs: {e}");
            None
        }
    };
    tauri::Builder::default()
        .plugin(tauri_plugin_updater::Builder::new().build())
        .manage(updates::Plate::default())
        .invoke_handler(tauri::generate_handler![media, send_art, carry, right_click, set_click_through, take_keys, keep_place, actions::act, apps::items, apps::open_item, apps::open_code, dock::dock_layer, dock::dock_spot, dock::dock_saved, summon::come_forward, summon::step_back, settings::get_settings, settings::change_settings, settings::reset_settings, settings::open_settings_file, controls::move_to_corner, asleep::game_mode, pet::windows, pet::perch_hold, updates::update_look, updates::update_fetch, updates::update_install])
        .setup(move |app| {
            let dir = exe_dir();
            let pos_file = dir.join("blackdrop-position.txt");
            let win = WebviewWindowBuilder::new(app, "main", WebviewUrl::App("index.html".into()))
                .title("Blackdrop")
                .inner_size(WIDTH, HEIGHT)
                .decorations(false)
                .transparent(true)
                .shadow(false)
                .resizable(false)
                .skip_taskbar(true)
                .always_on_bottom(true)
                .focused(false) // only counts for a window that is made visible: shown later, it took the keyboard. It is empty and see-through at first
                .data_directory(dir.join("blackdrop-data"))
                .initialization_script(if woken { "window.woken = true;" } else { "" }) // voice.js
                .build()?;
            match fs::read_to_string(&pos_file).ok().as_deref().and_then(parse_position) {
                Some(p) => win.set_position(p)?,
                None => place_default(&win)?,
            }
            win.on_window_event(|e| {
                if let WindowEvent::Moved(p) = e {
                    if p.x <= OFFSCREEN || p.y <= OFFSCREEN || dock::docked() || in_front() || CARRIED.load(Ordering::Relaxed) {
                        return; // on an edge the file keeps its place on the desktop; floating, keep_place does; in the hand, the drop is enough
                    }
                    let _ = save_position(p.x, p.y);
                }
            });
            build_tray(app.handle())?;
            settings::start(app.handle().clone());
            feed_cursor(win.clone());
            feed_media(win.clone());
            feed_audio(win.clone());
            feed_quiet(win.clone());
            dock::feed_beat(win.clone());
            place::feed(win.clone());
            seen::feed(win.clone());
            summon::listen(win.clone());
            updates::feed(app.handle().clone());
            if let Some(bell) = bell {
                bell.listen(win.clone());
            }
            feed_fullscreen(win);
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("Blackdrop failed to start");
}

#[cfg(test)]
mod tests {
    use super::parse_position;

    #[test]
    fn reads_saved_position() {
        let p = parse_position(" 1200, -40\n").unwrap();
        assert_eq!((p.x, p.y), (1200, -40));
    }

    #[test]
    fn ignores_broken_position_file() {
        assert!(parse_position("").is_none());
        assert!(parse_position("12").is_none());
        assert!(parse_position("a,b").is_none());
    }
}
