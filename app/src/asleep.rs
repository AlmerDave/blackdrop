//! Game mode: Blackdrop has closed, and this is what is left, an icon in the tray that brings it back. The same exe started
//! again, without the library and without a page: about 1 MB instead of 358. It does nothing until it is clicked.

use crate::once;
use std::{process::Command, sync::LazyLock, thread};
use tauri::AppHandle;
use windows::{
    core::{w, Result, HSTRING, PCWSTR},
    Win32::{
        Foundation::{HWND, LPARAM, LRESULT, WPARAM},
        UI::{
            HiDpi::{SetProcessDpiAwarenessContext, DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2},
            Shell::{ExtractIconExW, Shell_NotifyIconW, NIF_ICON, NIF_MESSAGE, NIF_TIP, NIM_ADD, NIM_DELETE, NOTIFYICONDATAW},
            WindowsAndMessaging::{
                CreateWindowExW, DefWindowProcW, DispatchMessageW, EndMenu, GetMessageW, PostMessageW, PostQuitMessage, RegisterClassW,
                RegisterWindowMessageW, HICON, MSG, WM_APP, WM_LBUTTONUP, WM_RBUTTONUP, WNDCLASSW, WS_EX_TOOLWINDOW, WS_POPUP,
            },
        },
    },
};

/// How the exe is started for it, and how it starts Blackdrop again: that one does not introduce itself (voice.js).
pub const ASLEEP: &str = "--asleep";
pub const WOKEN: &str = "--woken";

const CLASS: PCWSTR = w!("Blackdrop asleep");
const TIP: &str = "Blackdrop is asleep (right-click to wake it)";
const ICON: u32 = 2; // the number Blackdrop's own gets from the tray library (looked up 2026-12-26): Windows remembers by it whether you pinned it
const CLICKED: u32 = WM_APP;
const RUNG: u32 = WM_APP + 1; // Blackdrop.exe was opened by hand

/// Sent to every window when Explorer has started again, with an empty tray.
// SAFETY: only asks for the number of a named message.
static NEW_TASKBAR: LazyLock<u32> = LazyLock::new(|| unsafe { RegisterWindowMessageW(w!("TaskbarCreated")) });

fn start(how: &str) -> std::io::Result<()> {
    Command::new(std::env::current_exe()?).arg(how).spawn().map(drop)
}

/// Game mode on, from the panel and the tray. It leaves only once the other one has started.
#[tauri::command]
pub fn game_mode(app: AppHandle) -> std::result::Result<(), String> {
    start(ASLEEP).map_err(|e| format!("Game mode did not start: {e}"))?;
    app.exit(0);
    Ok(())
}

/// The whole life of the sleeping one. Without its icon nobody could wake it: then it wakes up by itself.
pub fn run() {
    if let Err(e) = rest() {
        eprintln!("[blackdrop] could not sleep: {e}");
        wake();
    }
}

fn rest() -> Result<()> {
    let Some(bell) = once::next()? else { return Ok(()) }; // clicked twice: another one sleeps already
    // SAFETY: the window belongs to this thread, which hears its messages until it ends; the class and the texts are constants.
    unsafe {
        let _ = SetProcessDpiAwarenessContext(DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2); // without it only the menu is blurred
        RegisterClassW(&WNDCLASSW { lpfnWndProc: Some(hear), lpszClassName: CLASS, ..Default::default() });
        let win = CreateWindowExW(WS_EX_TOOLWINDOW, CLASS, w!("Blackdrop"), WS_POPUP, 0, 0, 0, 0, None, None, None, None)?;
        show_icon(win)?;
        let to = win.0 as isize;
        thread::spawn(move || {
            while bell.wait() {
                let _ = PostMessageW(Some(HWND(to as *mut _)), RUNG, WPARAM(0), LPARAM(0));
            }
        });
        let mut msg = MSG::default();
        while GetMessageW(&mut msg, None, 0, 0).0 > 0 {
            DispatchMessageW(&msg);
        }
        let _ = Shell_NotifyIconW(NIM_DELETE, &icon(win));
    }
    Ok(())
}

fn icon(win: HWND) -> NOTIFYICONDATAW {
    let mut tip = [0; 128];
    tip.iter_mut().zip(TIP.encode_utf16()).for_each(|(to, from)| *to = from);
    NOTIFYICONDATAW {
        cbSize: std::mem::size_of::<NOTIFYICONDATAW>() as u32,
        hWnd: win,
        uID: ICON,
        uFlags: NIF_ICON | NIF_MESSAGE | NIF_TIP,
        uCallbackMessage: CLICKED,
        szTip: tip,
        ..Default::default()
    }
}

fn show_icon(win: HWND) -> Result<()> {
    let exe = HSTRING::from(std::env::current_exe().unwrap_or_default().as_os_str());
    let mut own = HICON::default();
    // SAFETY: fills `own` with the exe's small icon, which stays as long as this process.
    unsafe {
        ExtractIconExW(&exe, 0, None, Some(&mut own), 1);
        Shell_NotifyIconW(NIM_ADD, &NOTIFYICONDATAW { hIcon: own, ..icon(win) }).ok()
    }
}

fn wake() {
    match start(WOKEN) {
        // SAFETY: both only concern this thread.
        Ok(()) => unsafe {
            let _ = EndMenu(); // open, it would hold this one here, and the new one waits for it to leave
            PostQuitMessage(0)
        },
        Err(e) => eprintln!("[blackdrop] could not wake up: {e}"), // it sleeps on, and can be asked again
    }
}

/// The messages of its window, on its own thread.
unsafe extern "system" fn hear(win: HWND, msg: u32, a: WPARAM, b: LPARAM) -> LRESULT {
    match msg {
        CLICKED if matches!(b.0 as u32, WM_LBUTTONUP | WM_RBUTTONUP) => match crate::pick_line(&["Game mode", "Quit Blackdrop"], 1) {
            Ok(1) => wake(),
            Ok(2) => PostQuitMessage(0),
            Ok(_) => {}
            Err(e) => eprintln!("[blackdrop] the menu did not open: {e}"),
        },
        RUNG => wake(),
        _ if msg == *NEW_TASKBAR => drop(show_icon(win)),
        _ => return DefWindowProcW(win, msg, a, b),
    }
    LRESULT(0)
}
