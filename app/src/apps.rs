//! What the search can open: the apps Windows itself lists (the Start menu and Store apps), its settings pages and
//! the project folders. The page only ever gets to open something that is on this list, or a code's shortcut.

use serde::Serialize;
use std::{
    path::{Path, PathBuf},
    sync::Mutex,
    thread,
};
use windows::{
    core::{w, HSTRING, PCWSTR, PWSTR},
    Win32::{
        System::Com::{CoInitializeEx, CoTaskMemFree, CoUninitialize, COINIT_APARTMENTTHREADED},
        UI::{
            Shell::{
                BHID_EnumItems, IEnumShellItems, IShellItem, SHCreateItemFromParsingName, ShellExecuteExW,
                SEE_MASK_FLAG_NO_UI, SEE_MASK_NOASYNC, SHELLEXECUTEINFOW, SIGDN_NORMALDISPLAY, SIGDN_PARENTRELATIVEPARSING,
            },
            WindowsAndMessaging::SW_SHOWNORMAL,
        },
    },
};

const PROJECTS: &str = r"C:\sandbox";
const NOT_APPS: [&str; 9] = [".url", ".html", ".htm", ".chm", ".txt", ".pdf", ".rtf", ".md", ".ini"];
const SETTINGS: [(&str, &str); 16] = [
    ("Bluetooth", "bluetooth"),
    ("Wi-Fi", "network-wifi"),
    ("Network", "network-status"),
    ("Sound", "sound"),
    ("Display", "display"),
    ("Night light", "nightlight"),
    ("Notifications", "notifications"),
    ("Power and battery", "powersleep"),
    ("Storage", "storagesense"),
    ("Installed apps", "appsfeatures"),
    ("Default apps", "defaultapps"),
    ("Startup apps", "startupapps"),
    ("Wallpaper", "personalization-background"),
    ("Taskbar", "taskbar"),
    ("Mouse", "mousetouchpad"),
    ("Windows Update", "windowsupdate"),
];

/// The list the page was given last: the only things open_item opens.
static LIST: Mutex<Vec<Item>> = Mutex::new(Vec::new());

#[derive(Clone, Copy, Debug, PartialEq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum Kind {
    App,
    Setting,
    Folder,
}

#[derive(Clone, Debug, Serialize)]
pub struct Item {
    name: String,
    kind: Kind,
    id: String,
}

/// Runs work on a thread of its own, set up the way the shell wants it. Never on the shared worker threads: the music
/// commands wait there, and waiting on a thread set up like this can hang.
fn on_shell_thread<T: Send + 'static>(work: impl FnOnce() -> windows::core::Result<T> + Send + 'static) -> Result<T, String> {
    let run = move || {
        // SAFETY: started and ended on this one thread, around everything that uses it.
        unsafe {
            CoInitializeEx(None, COINIT_APARTMENTTHREADED).ok()?;
            let out = work();
            CoUninitialize();
            out
        }
    };
    thread::spawn(run).join().map_err(|_| "the shell thread broke".to_string())?.map_err(|e| e.to_string())
}

/// Start also lists web links, manuals and uninstallers; those only get in the way.
fn worth_opening(name: &str, id: &str) -> bool {
    let (name, id) = (name.to_lowercase(), id.to_lowercase());
    !(id.contains("://") || NOT_APPS.iter().any(|end| id.ends_with(end)) || name.contains("uninstall"))
}

/// Every app Windows lists in shell:AppsFolder, the same list the Start menu shows. Takes about a second; on_shell_thread only.
fn installed() -> windows::core::Result<Vec<Item>> {
    let mut found = Vec::new();
    // SAFETY: plain COM calls on this thread; every interface is released when it drops.
    unsafe {
        let folder: IShellItem = SHCreateItemFromParsingName(w!("shell:AppsFolder"), None)?;
        let all: IEnumShellItems = folder.BindToHandler(None, &BHID_EnumItems)?;
        loop {
            let (mut next, mut got) = ([None], 0);
            all.Next(&mut next, Some(&mut got))?;
            let (Some(app), 1) = (next[0].take(), got) else { break };
            let (Ok(name), Ok(id)) = (app.GetDisplayName(SIGDN_NORMALDISPLAY), app.GetDisplayName(SIGDN_PARENTRELATIVEPARSING)) else { continue };
            let (name, id) = (taken(name), taken(id));
            if worth_opening(&name, &id) {
                found.push(Item { name, kind: Kind::App, id });
            }
        }
    }
    Ok(found)
}

/// Copies a string Windows allocated and gives its memory back.
unsafe fn taken(s: PWSTR) -> String {
    let text = s.to_string().unwrap_or_default();
    CoTaskMemFree(Some(s.0 as _));
    text
}

fn settings() -> Vec<Item> {
    SETTINGS.iter().map(|(name, page)| Item { name: name.to_string(), kind: Kind::Setting, id: format!("ms-settings:{page}") }).collect()
}

/// The folders right inside root. One that isn't there is no folders.
fn folders(root: &Path) -> Vec<Item> {
    let Ok(all) = std::fs::read_dir(root) else { return Vec::new() };
    all.flatten()
        .filter(|f| f.path().is_dir())
        .map(|f| Item { name: f.file_name().to_string_lossy().into_owned(), kind: Kind::Folder, id: f.path().to_string_lossy().into_owned() })
        .filter(|f| !f.name.starts_with('.'))
        .collect()
}

/// What Windows is told to open for an id, or None when it is not on the list.
fn target(list: &[Item], id: &str) -> Option<String> {
    let item = list.iter().find(|i| i.id == id)?;
    Some(match item.kind {
        Kind::App => format!(r"shell:AppsFolder\{id}"),
        Kind::Setting | Kind::Folder => id.to_string(),
    })
}

/// Everything the search finds, read afresh. async: it runs beside the window, never holding it up.
#[tauri::command]
pub async fn items() -> Result<Vec<Item>, String> {
    let mut all = on_shell_thread(installed)?;
    all.extend(settings());
    all.extend(folders(Path::new(PROJECTS)));
    *LIST.lock().map_err(|e| e.to_string())? = all.clone();
    Ok(all)
}

#[tauri::command]
pub async fn open_item(id: String) -> Result<(), String> {
    open(target(&LIST.lock().map_err(|e| e.to_string())?, &id).ok_or("not on the list")?)
}

/// The shortcut a code opens. Only letters and digits, so what is typed can never lead out of the folder.
fn code_file(dir: &Path, code: &str) -> Option<PathBuf> {
    let code: String = code.split_whitespace().collect();
    let plain = !code.is_empty() && code.chars().all(|c| c.is_ascii_alphanumeric());
    plain.then(|| dir.join(code + ".lnk")).filter(|f| f.is_file())
}

/// A code opens the shortcut of that name in codes\ next to the exe. False when there is none.
/// The codes are only those file names: no list of them reaches the page, and none is in the program.
#[tauri::command]
pub async fn open_code(code: String) -> Result<bool, String> {
    let Some(file) = code_file(&crate::exe_dir().join("codes"), &code) else { return Ok(false) };
    open(file.to_string_lossy().into_owned()).map(|()| true)
}

/// Opens it the way a double click would.
fn open(what: String) -> Result<(), String> {
    on_shell_thread(move || {
        let what = HSTRING::from(what);
        let mut how = SHELLEXECUTEINFOW {
            cbSize: size_of::<SHELLEXECUTEINFOW>() as u32,
            fMask: SEE_MASK_NOASYNC | SEE_MASK_FLAG_NO_UI, // done before this thread ends, and no error box: the goo shakes its head
            lpVerb: w!("open"),
            lpFile: PCWSTR(what.as_ptr()),
            nShow: SW_SHOWNORMAL.0,
            ..Default::default()
        };
        // SAFETY: how and the strings in it outlive the call.
        unsafe { ShellExecuteExW(&mut how) }
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn item(name: &str, kind: Kind, id: &str) -> Item {
        Item { name: name.into(), kind, id: id.into() }
    }

    #[test]
    fn leaves_out_web_links_manuals_and_uninstallers() {
        for (name, id) in [
            ("VideoLAN Website", "http://www.videolan.org/"),
            ("Get Help", "https://support.example.com"),
            ("Git FAQs (Frequently Asked Questions)", r"{6D809377-6AF0}\Git\faq.URL"),
            ("Release Notes", r"C:\Program Files\Tool\notes.html"),
            ("Documentation", r"C:\Program Files\Tool\manual.chm"),
            ("Uninstall Tool", r"C:\Program Files\Tool\unins000.exe"),
            ("Tool uninstaller", r"C:\Program Files\Tool\remove.exe"),
        ] {
            assert!(!worth_opening(name, id), "{name}");
        }
    }

    #[test]
    fn keeps_real_apps() {
        for (name, id) in [
            ("Spotify", "Spotify"),
            ("Google Chrome", "Chrome"),
            ("Calculator", "Microsoft.WindowsCalculator_8wekyb3d8bbwe!App"),
            ("Notepad++", r"C:\Program Files\Notepad++\notepad++.exe"),
        ] {
            assert!(worth_opening(name, id), "{name}");
        }
    }

    #[test]
    fn every_settings_page_has_a_name_and_a_settings_address() {
        let pages = settings();
        assert!(pages.len() >= 15);
        for p in &pages {
            assert!(p.id.starts_with("ms-settings:") && p.id.len() > 12 && !p.name.is_empty(), "{p:?}");
            assert_eq!(p.kind, Kind::Setting);
        }
    }

    #[test]
    fn lists_the_folders_but_not_files_or_hidden_ones() {
        let root = std::env::temp_dir().join(format!("blackdrop-folders-{}", std::process::id()));
        for d in ["one", "two", ".git"] {
            std::fs::create_dir_all(root.join(d)).unwrap();
        }
        std::fs::write(root.join("file.txt"), "").unwrap();
        let mut names: Vec<_> = folders(&root).into_iter().map(|f| f.name).collect();
        names.sort();
        std::fs::remove_dir_all(&root).unwrap();
        assert_eq!(names, ["one", "two"]);
    }

    #[test]
    fn no_project_folder_is_no_folders() {
        assert!(folders(std::path::Path::new(r"C:\no such place at all")).is_empty());
    }

    #[test]
    fn opens_only_what_is_on_the_list() {
        let list = [
            item("Calculator", Kind::App, "Calc!App"),
            item("Bluetooth", Kind::Setting, "ms-settings:bluetooth"),
            item("bato", Kind::Folder, r"C:\sandbox\bato"),
        ];
        assert_eq!(target(&list, "Calc!App").as_deref(), Some(r"shell:AppsFolder\Calc!App"));
        assert_eq!(target(&list, "ms-settings:bluetooth").as_deref(), Some("ms-settings:bluetooth"));
        assert_eq!(target(&list, r"C:\sandbox\bato").as_deref(), Some(r"C:\sandbox\bato"));
        for id in ["", "calc.exe", r"C:\Windows\System32\cmd.exe", "https://example.com", "Calc!App ", r"C:\sandbox\bato\.."] {
            assert_eq!(target(&list, id), None, "{id}");
        }
    }

    #[test]
    fn a_code_opens_only_a_shortcut_of_that_name_in_its_folder() {
        let root = std::env::temp_dir().join(format!("blackdrop-codes-{}", std::process::id()));
        let dir = root.join("codes");
        std::fs::create_dir_all(&dir).unwrap();
        for f in ["OPENSESAME.lnk", "notes.txt", r"..\outside.lnk"] {
            std::fs::write(dir.join(f), "").unwrap();
        }
        let right = ["OPENSESAME", "opensesame", " Open Sesame "].map(|c| code_file(&dir, c).is_some());
        let wrong = ["", " ", "OPENSESAM", "OPENSESAME.lnk", "notes", r"..\outside", "../outside", r"C:\Windows\explorer", "open*", "ñ"]
            .map(|c| code_file(&dir, c));
        let no_folder = code_file(&root.join("none"), "OPENSESAME");
        std::fs::remove_dir_all(&root).unwrap();
        assert_eq!(right, [true; 3]);
        assert!(wrong.iter().all(Option::is_none), "{wrong:?}");
        assert_eq!(no_folder, None);
    }

    #[test]
    fn something_that_is_gone_is_an_error() {
        assert!(open(r"C:\no such place at all\app.exe".into()).is_err());
    }

    /// By hand only, it opens three windows: cargo test -- --ignored
    #[test]
    #[ignore = "opens real windows"]
    fn opens_an_app_a_settings_page_and_a_folder() {
        for what in [r"shell:AppsFolder\Microsoft.WindowsCalculator_8wekyb3d8bbwe!App", "ms-settings:display", PROJECTS] {
            assert_eq!(open(what.into()), Ok(()), "{what}");
        }
        assert!(open(r"shell:AppsFolder\no.such.app_1!App".into()).is_err());
    }

    /// Asks the real Windows on this PC: every one has a few dozen apps, File Explorer among them.
    #[test]
    fn windows_lists_its_apps() {
        let apps = on_shell_thread(installed).unwrap();
        assert!(apps.len() > 20, "only {}", apps.len());
        assert!(apps.iter().all(|a| !a.name.is_empty() && !a.id.is_empty() && a.kind == Kind::App));
        assert!(apps.iter().any(|a| a.id.contains("Microsoft.Windows.Explorer")), "no File Explorer");
    }
}
