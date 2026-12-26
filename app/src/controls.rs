// The control panel's window (ui/controls.html), opened from the tray. Closed, it is gone and costs no memory.
use std::thread;

use tauri::{AppHandle, Manager, PhysicalPosition, WebviewUrl, WebviewWindowBuilder};

const NAME: &str = "controls";
const WIDTH: f64 = 420.0;
const HEIGHT: f64 = 640.0;

pub fn open(app: &AppHandle) {
    let app = app.clone();
    // Made on the app's own thread, the window would wait for itself forever.
    thread::spawn(move || {
        if let Err(e) = show(&app) {
            eprintln!("[blackdrop] the control panel did not open: {e}");
        }
    });
}

fn show(app: &AppHandle) -> tauri::Result<()> {
    if let Some(win) = app.get_webview_window(NAME) {
        win.unminimize()?;
        return win.set_focus();
    }
    let win = WebviewWindowBuilder::new(app, NAME, WebviewUrl::App("controls.html".into()))
        .title("Blackdrop control panel")
        .inner_size(WIDTH, HEIGHT)
        .decorations(false)
        .transparent(true)
        .shadow(false)
        .resizable(false)
        .maximizable(false)
        .visible(false)
        .data_directory(crate::exe_dir().join("blackdrop-data")) // the widget's own: two pages of one browser
        .build()?;
    // In the middle of the screen Blackdrop is on.
    let on = app.get_webview_window("main").and_then(|w| w.current_monitor().ok().flatten());
    if let Some(m) = on.or(win.primary_monitor()?) {
        let (at, size, s) = (m.work_area().position, m.work_area().size, m.scale_factor());
        let middle = |from: i32, room: u32, take: f64| from + ((room as f64 - take * s) / 2.0).max(0.0) as i32;
        win.set_position(PhysicalPosition::new(middle(at.x, size.width, WIDTH), middle(at.y, size.height, HEIGHT)))?;
    }
    win.show()?;
    win.set_focus()
}

#[tauri::command]
pub fn move_to_corner(app: AppHandle) -> Result<(), String> {
    let win = app.get_webview_window("main").ok_or("Blackdrop's window is gone")?;
    crate::place_default(&win).map_err(|e| e.to_string())
}
