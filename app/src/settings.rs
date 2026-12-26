// Blackdrop's habits, kept in one file next to the exe. The control panel and the tray write to it, a hand edit is picked
// up within two seconds, and what the user typed there is never thrown away. Names, defaults and choices: ui/settings.json.
use std::{
    fs,
    io::ErrorKind,
    path::{Path, PathBuf},
    sync::{
        atomic::{AtomicBool, Ordering},
        LazyLock, Mutex,
    },
    thread,
    time::{Duration, SystemTime},
};

use serde::Serialize;
use serde_json::{Map, Value};
use tauri::{AppHandle, Emitter};
use windows::{
    core::{w, HSTRING, PCWSTR},
    Win32::{
        Foundation::ERROR_FILE_NOT_FOUND,
        System::Registry::{RegDeleteKeyValueW, RegGetValueW, RegSetKeyValueW, HKEY_CURRENT_USER, REG_SZ, RRF_RT_REG_SZ},
    },
};

const LOOK_EVERY: Duration = Duration::from_secs(2);
const RUN_KEY: PCWSTR = w!("Software\\Microsoft\\Windows\\CurrentVersion\\Run");

static RULES: LazyLock<Value> =
    LazyLock::new(|| serde_json::from_str(include_str!("../ui/settings.json")).expect("ui/settings.json is valid"));

/// What the pages are told: every setting, checked, and what is wrong with the file.
#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct View {
    settings: Value,
    warnings: Vec<String>,
    error: Option<String>,
}

struct Now {
    view: View,
    stamp: Option<SystemTime>,
}

static NOW: LazyLock<Mutex<Now>> = LazyLock::new(|| {
    Mutex::new(Now { view: View { settings: defaults().clone(), warnings: Vec::new(), error: None }, stamp: None })
});

/// One change at a time, up to telling the pages. Never taken on the app's main thread: the tray's tick waits for that.
static TURN: Mutex<()> = Mutex::new(());

/// Stand still while something is fullscreen.
static PAUSES: AtomicBool = AtomicBool::new(true);

pub fn pauses() -> bool {
    PAUSES.load(Ordering::Relaxed)
}

fn defaults() -> &'static Value {
    &RULES["defaults"]
}

fn file() -> PathBuf {
    crate::exe_dir().join("blackdrop-settings.json")
}

fn stamp(path: &Path) -> Option<SystemTime> {
    fs::metadata(path).and_then(|m| m.modified()).ok()
}

/// Every setting by its dotted name ("life.acts.nap") with its default.
fn each(group: &Value, at: &str, out: &mut Vec<(String, Value)>) {
    for (name, value) in group.as_object().into_iter().flatten() {
        let key = if at.is_empty() { name.clone() } else { format!("{at}.{name}") };
        if value.is_object() {
            each(value, &key, out);
        } else {
            out.push((key, value.clone()));
        }
    }
}

/// What a setting must be, if this value is not that.
fn misfit(key: &str, default: &Value, value: &Value) -> Option<String> {
    if let Some(choices) = RULES["choices"][key].as_array() {
        let names: Vec<_> = choices.iter().filter_map(Value::as_str).collect();
        return (!choices.contains(value)).then(|| format!("one of {}", names.join(", ")));
    }
    match default {
        Value::Bool(_) => (!value.is_boolean()).then(|| "true or false".into()),
        _ => (!value.is_number()).then(|| "a number".into()),
    }
}

/// The file's settings with every gap and mistake filled by the default, and a line for every mistake.
fn checked(default: &Value, file: Option<&Value>, key: &str, warnings: &mut Vec<String>) -> Value {
    let Some(value) = file else { return default.clone() };
    if let Value::Object(parts) = default {
        if !value.is_object() {
            warnings.push(format!("{key}: {value} is not a group of settings; using the defaults"));
            return default.clone();
        }
        let part = |(name, d): (&String, &Value)| {
            let key = if key.is_empty() { name.clone() } else { format!("{key}.{name}") };
            (name.clone(), checked(d, value.get(name), &key, warnings))
        };
        return Value::Object(parts.iter().map(part).collect::<Map<_, _>>());
    }
    let Some(wanted) = misfit(key, default, value) else { return value.clone() };
    let using = default.as_str().map_or(default.to_string(), String::from);
    warnings.push(format!("{key}: {value} is not {wanted}; using {using}"));
    default.clone()
}

/// The file as it is, or None when there is none.
fn read(path: &Path) -> Result<Option<Value>, String> {
    let text = match fs::read_to_string(path) {
        Ok(text) => text,
        Err(e) if e.kind() == ErrorKind::NotFound => return Ok(None),
        Err(e) => return Err(format!("The settings file cannot be read ({e}).")),
    };
    match serde_json::from_str::<Value>(text.trim_start_matches('\u{feff}')) {
        Ok(value) if value.is_object() => Ok(Some(value)),
        Ok(_) => Err("The settings file has to start with { and end with }.".into()),
        Err(e) => Err(format!("The settings file has an error at line {}, column {}.", e.line(), e.column())),
    }
}

/// Written beside it and swapped in, so a crash never leaves half a file.
fn write(path: &Path, value: &Value) -> Result<(), String> {
    let part = path.with_extension("json.part");
    let text = serde_json::to_string_pretty(value).map_err(|e| e.to_string())? + "\n";
    fs::write(&part, text).and_then(|()| fs::rename(&part, path)).map_err(|e| format!("The settings could not be saved ({e})."))
}

/// What the file says now. A broken one keeps the last good settings.
fn look(path: &Path, last: &Value) -> View {
    let mut warnings = Vec::new();
    match read(path) {
        Ok(file) => View { settings: checked(defaults(), file.as_ref(), "", &mut warnings), warnings, error: None },
        Err(e) => View { settings: last.clone(), warnings, error: Some(e) },
    }
}

/// The name on a setting's path under which something else than a group was typed.
fn in_the_way<'a>(file: &Value, key: &'a str) -> Option<&'a str> {
    let group = |at: usize| file.pointer(&format!("/{}", key[..at].replace('.', "/")));
    key.match_indices('.').find(|&(at, _)| group(at).is_some_and(|g| !g.is_object())).map(|(at, _)| &key[..at])
}

fn put(file: &mut Value, key: &str, value: Value) {
    let mut at = file;
    for name in key.split('.') {
        if !at.is_object() {
            *at = Value::Object(Map::new());
        }
        at = &mut at[name];
    }
    *at = value;
}

/// Changes some settings in the file as it is this moment, so a hand edit made a second ago stays. Never touches a broken one.
fn change(path: &Path, changes: &[(String, Value)]) -> Result<(), String> {
    let mut known = Vec::new();
    each(defaults(), "", &mut known);
    let mut file = read(path)?.unwrap_or_else(|| defaults().clone());
    for (key, value) in changes {
        let (_, default) = known.iter().find(|(k, _)| k == key && k != "version").ok_or(format!("There is no setting {key}."))?;
        if let Some(wanted) = misfit(key, default, value) {
            return Err(format!("{key} has to be {wanted}."));
        }
        if let Some(group) = in_the_way(&file, key) {
            return Err(format!("{group} is not a group of settings in the settings file. Mend it there, or reset."));
        }
        put(&mut file, key, value.clone());
    }
    write(path, &file)
}

/// Every setting back to its default, in a new file if this one is broken. Names Blackdrop does not know are kept.
fn reset(path: &Path) -> Result<(), String> {
    let mut known = Vec::new();
    each(defaults(), "", &mut known);
    let mut file = read(path).ok().flatten().unwrap_or_else(|| defaults().clone());
    known.into_iter().for_each(|(key, value)| put(&mut file, &key, value));
    write(path, &file)
}

/// The line Windows runs at sign-in.
fn run_line(exe: &Path) -> String {
    format!("\"{}\"", exe.display())
}

/// What Windows runs under our name at sign-in is this very exe.
fn sign_in_is_ours() -> bool {
    let mut text = [0u16; 1024];
    let mut size = std::mem::size_of_val(&text) as u32;
    // SAFETY: fills the text, no more than `size` bytes of it.
    let got = unsafe { RegGetValueW(HKEY_CURRENT_USER, RUN_KEY, w!("Blackdrop"), RRF_RT_REG_SZ, None, Some(text.as_mut_ptr().cast()), Some(&mut size)) };
    let line = &text[..(size as usize / 2).saturating_sub(1).min(text.len())]; // without the zero at its end
    got.is_ok() && std::env::current_exe().is_ok_and(|exe| run_line(&exe) == String::from_utf16_lossy(line))
}

/// The entry has to be written or removed. Off removes only our own: a second copy must not undo the installed one's.
fn sign_in_due(was: bool, on: bool, starting: bool, ours: bool) -> bool {
    (on != was || starting) && on != ours
}

fn start_with_windows(on: bool) -> Result<(), String> {
    let exe = std::env::current_exe().map_err(|e| e.to_string())?;
    let line = HSTRING::from(run_line(&exe));
    // SAFETY: the text outlives the call, and its size in bytes includes the zero at its end.
    let done = unsafe {
        if on {
            RegSetKeyValueW(HKEY_CURRENT_USER, RUN_KEY, w!("Blackdrop"), REG_SZ.0, Some(line.as_ptr().cast()), (line.len() as u32 + 1) * 2)
        } else {
            RegDeleteKeyValueW(HKEY_CURRENT_USER, RUN_KEY, w!("Blackdrop"))
        }
    };
    if !on && done == ERROR_FILE_NOT_FOUND {
        return Ok(());
    }
    done.ok().map_err(|e| e.to_string())
}

/// Reads the file and passes on what it says: to the parts here, the tray's tick and the pages.
fn refresh(app: &AppHandle, starting: bool) {
    let path = file();
    let stamp = stamp(&path);
    let mut now = NOW.lock().unwrap_or_else(|e| e.into_inner());
    let (was, mut view) = (now.view.settings.clone(), look(&path, &now.view.settings));
    let with_windows = |s: &Value| s["system"]["startWithWindows"] == true;
    let on = with_windows(&view.settings);
    // At a start too: the exe may have moved, or the switch been turned by hand. A broken file says nothing about it.
    if view.error.is_none() && sign_in_due(with_windows(&was), on, starting, sign_in_is_ours()) {
        if let Err(e) = start_with_windows(on) {
            view.warnings.push(format!("Windows did not take \"Start with Windows\": {e}"));
        }
    }
    *now = Now { view: view.clone(), stamp };
    drop(now);
    PAUSES.store(view.settings["system"]["pauseFullscreen"] == true, Ordering::Relaxed);
    crate::set_talks(app, view.settings["voice"]["talks"] == true);
    let touch = &view.settings["touch"];
    crate::set_front(app, touch["floats"] == true && touch["island"] != true); // as in ui/settings.js
    let _ = app.emit("settings", view);
}

/// Does something to the file, then takes in what came of it.
fn settle(app: &AppHandle, edit: impl FnOnce(&Path) -> Result<(), String>) -> Result<(), String> {
    let _turn = TURN.lock().unwrap_or_else(|e| e.into_inner());
    let done = edit(&file());
    refresh(app, false);
    done
}

/// Reads the file for the first time, makes one if there is none, and keeps an eye on it.
pub fn start(app: AppHandle) {
    let silent = crate::exe_dir().join("blackdrop-silent.txt"); // where the tray's voice switch was kept before
    if silent.exists() && change(&file(), &[("voice.talks".into(), false.into())]).is_ok() {
        let _ = fs::remove_file(silent);
    }
    let _ = fs::remove_file(crate::exe_dir().join("blackdrop-front.txt")); // "Bring to front" was kept there: now it floats
    if !file().exists() {
        if let Err(e) = write(&file(), defaults()) {
            eprintln!("[blackdrop] {e}");
        }
    }
    thread::spawn(move || {
        let mut starting = true;
        loop {
            {
                let _turn = TURN.lock().unwrap_or_else(|e| e.into_inner());
                let (seen, broken) = { let now = NOW.lock().unwrap_or_else(|e| e.into_inner()); (now.stamp, now.view.error.is_some()) };
                // Another program may have held the file for a moment: then it reads well the next time, without a new edit.
                if starting || stamp(&file()) != seen || (broken && read(&file()).is_ok()) {
                    refresh(&app, starting);
                }
            }
            starting = false;
            thread::sleep(LOOK_EVERY);
        }
    });
}

/// Switches turned from a menu.
fn turn(app: &AppHandle, switches: &'static [(&'static str, bool)]) {
    let app = app.clone();
    thread::spawn(move || {
        if settle(&app, |path| change(path, &switches.iter().map(|(key, on)| (key.to_string(), (*on).into())).collect::<Vec<_>>())).is_err() {
            crate::controls::open(&app); // the file is broken: the panel says where
        }
    });
}

/// The tray's tick.
pub fn talk(app: &AppHandle, on: bool) {
    turn(app, if on { &[("voice.talks", true)] } else { &[("voice.talks", false)] });
}

/// The first line of the right-click menu. As an island it does not float.
pub fn float(app: &AppHandle, on: bool) {
    turn(app, if on { &[("touch.floats", true), ("touch.island", false)] } else { &[("touch.floats", false)] });
}

#[tauri::command]
pub async fn get_settings() -> View {
    NOW.lock().unwrap_or_else(|e| e.into_inner()).view.clone()
}

#[tauri::command]
pub async fn change_settings(app: AppHandle, changes: Vec<(String, Value)>) -> Result<(), String> {
    settle(&app, |path| change(path, &changes))
}

#[tauri::command]
pub async fn reset_settings(app: AppHandle) -> Result<(), String> {
    settle(&app, reset)
}

#[tauri::command]
pub async fn open_settings_file() -> Result<(), String> {
    if !file().exists() {
        write(&file(), defaults())?;
    }
    std::process::Command::new("notepad.exe").arg(file()).spawn().map(drop).map_err(|e| e.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    /// A settings file of its own for one test, gone afterwards.
    struct Kept(PathBuf);
    impl Kept {
        fn new(name: &str, text: Option<&str>) -> Self {
            let path = std::env::temp_dir().join(format!("blackdrop-test-{}-{name}.json", std::process::id()));
            let _ = fs::remove_file(&path);
            if let Some(text) = text {
                fs::write(&path, text).unwrap();
            }
            Kept(path)
        }
        fn text(&self) -> String {
            fs::read_to_string(&self.0).unwrap()
        }
        fn json(&self) -> Value {
            serde_json::from_str(&self.text()).unwrap()
        }
        fn look(&self) -> View {
            look(&self.0, defaults())
        }
    }
    impl Drop for Kept {
        fn drop(&mut self) {
            let _ = fs::remove_file(&self.0);
        }
    }
    fn one(key: &str, value: impl Into<Value>) -> Vec<(String, Value)> {
        vec![(key.into(), value.into())]
    }

    #[test]
    fn no_file_means_the_defaults() {
        let view = Kept::new("none", None).look();
        assert_eq!((&view.settings, view.warnings.len(), view.error), (defaults(), 0, None));
    }

    #[test]
    fn a_partial_file_keeps_what_it_says() {
        let view = Kept::new("partial", Some(r#"{ "life": { "lively": "calm", "acts": { "nap": false } } }"#)).look();
        assert_eq!(view.settings["life"]["lively"], "calm");
        assert_eq!(view.settings["life"]["acts"]["nap"], false);
        assert_eq!(view.settings["life"]["acts"]["frog"], true);
        assert_eq!(view.settings["music"]["bass"], "full");
        assert!(view.warnings.is_empty());
    }

    #[test]
    fn a_wrong_value_falls_back_and_says_so() {
        let view = Kept::new("wrong", Some(r#"{ "life": { "lively": "wild", "eatCursor": 1 }, "music": 5 }"#)).look();
        assert_eq!(&view.settings, defaults());
        assert_eq!(
            view.warnings,
            [
                r#"life.lively: "wild" is not one of calm, normal, lively; using normal"#,
                "life.eatCursor: 1 is not true or false; using true",
                "music: 5 is not a group of settings; using the defaults",
            ]
        );
    }

    #[test]
    fn unknown_names_and_their_order_survive_a_save() {
        let f = Kept::new("unknown", Some(r#"{ "zebra": 1, "life": { "mine": [1, 2] }, "alpha": null }"#));
        change(&f.0, &one("life.lively", "lively")).unwrap();
        assert_eq!(f.json(), json!({ "zebra": 1, "life": { "mine": [1, 2], "lively": "lively" }, "alpha": null }));
        assert!(f.text().find("zebra") < f.text().find("alpha"));
    }

    #[test]
    fn a_change_keeps_a_hand_edit_made_just_before() {
        let f = Kept::new("hand", None);
        change(&f.0, &one("life.eatCursor", false)).unwrap();
        fs::write(&f.0, f.text().replace(r#""bass": "full""#, r#""bass": "soft""#)).unwrap();
        change(&f.0, &one("body.locked", true)).unwrap();
        let s = f.look().settings;
        assert_eq!((&s["life"]["eatCursor"], &s["music"]["bass"], &s["body"]["locked"]), (&json!(false), &json!("soft"), &json!(true)));
    }

    #[test]
    fn a_broken_file_keeps_the_last_good_settings_and_is_never_written() {
        let broken = "{ \"life\": {\n  \"lively\": \"calm\"\n  \"eatCursor\": true } }";
        let f = Kept::new("broken", Some(broken));
        let last = json!({ "last": "good" });
        let view = look(&f.0, &last);
        assert_eq!(view.settings, last);
        assert_eq!(view.error.as_deref(), Some("The settings file has an error at line 3, column 3."));
        assert!(change(&f.0, &one("body.locked", true)).is_err());
        assert_eq!(f.text(), broken);
    }

    #[test]
    fn reset_restores_every_setting_and_keeps_unknown_names() {
        let f = Kept::new("reset", Some(r#"{ "mine": 7, "life": { "lively": "calm" }, "music": 5 }"#));
        reset(&f.0).unwrap();
        assert_eq!(&f.look().settings, defaults());
        assert_eq!(f.json()["mine"], 7);
    }

    #[test]
    fn reset_replaces_a_broken_file() {
        let f = Kept::new("reset-broken", Some("{ oops"));
        reset(&f.0).unwrap();
        assert_eq!(&f.json(), defaults());
    }

    #[test]
    fn the_page_cannot_write_what_does_not_exist_or_fit() {
        let f = Kept::new("trust", None);
        for (key, value) in [("life.lively", json!("wild")), ("body.locked", json!("yes")), ("version", json!(9)), ("life", json!({})), ("x.y", json!(1))] {
            assert!(change(&f.0, &one(key, value)).is_err(), "{key}");
        }
        assert!(!f.0.exists());
    }

    #[test]
    fn takes_a_file_notepad_saved_with_a_mark_at_its_start() {
        assert_eq!(Kept::new("mark", Some("\u{feff}{ \"body\": { \"locked\": true } }")).look().settings["body"]["locked"], true);
    }

    #[test]
    fn a_change_never_replaces_what_was_typed_where_a_group_belongs() {
        let typed = r#"{ "life": { "acts": false } }"#;
        let f = Kept::new("group", Some(typed));
        assert!(change(&f.0, &one("life.acts.nap", true)).is_err_and(|e| e.contains("life.acts")));
        assert_eq!(f.text(), typed);
        change(&f.0, &one("life.lively", "calm")).unwrap();
        assert_eq!(f.json(), json!({ "life": { "acts": false, "lively": "calm" } }));
    }

    #[test]
    fn the_sign_in_entry_follows_the_switch_and_only_our_own_is_ever_removed() {
        // (was on, is on, at a start, the entry is ours) -> write or remove it
        for (case, due) in [
            ((false, true, false, false), true),   // switched on
            ((true, false, false, true), true),    // switched off
            ((true, false, false, false), false),  // off, but the entry is another copy's
            ((false, false, true, true), true),    // switched off by hand while it was not running
            ((false, false, true, false), false),  // off, and another copy's entry or none
            ((false, true, true, false), true),    // on, and the exe has moved
            ((false, true, true, true), false),    // on, and right already
            ((true, true, false, true), false),    // some other setting changed
        ] {
            let (was, on, starting, ours) = case;
            assert_eq!(sign_in_due(was, on, starting, ours), due, "{case:?}");
        }
    }

    #[test]
    fn the_sign_in_line_is_quoted() {
        assert_eq!(run_line(Path::new(r"C:\My Apps\Blackdrop.exe")), "\"C:\\My Apps\\Blackdrop.exe\"");
    }
}
