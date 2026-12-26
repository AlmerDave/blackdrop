//! What the circle does to Windows (ui/circle.js): it presses the keys a hand would. Only the lock has no keys an app may press.
use windows::Win32::{
    System::Shutdown::LockWorkStation,
    UI::Input::KeyboardAndMouse::{
        SendInput, INPUT, INPUT_0, INPUT_KEYBOARD, KEYBDINPUT, KEYEVENTF_EXTENDEDKEY, KEYEVENTF_KEYUP, VIRTUAL_KEY, VK_A, VK_D, VK_LWIN, VK_N,
        VK_SNAPSHOT, VK_TAB, VK_VOLUME_DOWN, VK_VOLUME_MUTE, VK_VOLUME_UP,
    },
};

const KEYS: [(&str, &[VIRTUAL_KEY]); 8] = [
    ("screenshot", &[VK_LWIN, VK_SNAPSHOT]), // into Pictures\Screenshots
    ("desktop", &[VK_LWIN, VK_D]),
    ("apps", &[VK_LWIN, VK_TAB]),
    ("controls", &[VK_LWIN, VK_A]),
    ("alerts", &[VK_LWIN, VK_N]), // the notifications, with the calendar
    ("louder", &[VK_VOLUME_UP]),
    ("quieter", &[VK_VOLUME_DOWN]),
    ("mute", &[VK_VOLUME_MUTE]),
];
/// Keys Windows only knows with this flag.
const EXTENDED: [VIRTUAL_KEY; 5] = [VK_LWIN, VK_SNAPSHOT, VK_VOLUME_DOWN, VK_VOLUME_MUTE, VK_VOLUME_UP];

fn keys_of(name: &str) -> Option<&'static [VIRTUAL_KEY]> {
    KEYS.iter().find(|(n, _)| *n == name).map(|(_, keys)| *keys)
}

/// Down in order, up in reverse: (key, up).
fn strokes(keys: &[VIRTUAL_KEY]) -> Vec<(VIRTUAL_KEY, bool)> {
    keys.iter().map(|k| (*k, false)).chain(keys.iter().rev().map(|k| (*k, true))).collect()
}

fn input((key, up): (VIRTUAL_KEY, bool)) -> INPUT {
    let mut flags = Default::default();
    if EXTENDED.contains(&key) {
        flags |= KEYEVENTF_EXTENDEDKEY;
    }
    if up {
        flags |= KEYEVENTF_KEYUP;
    }
    INPUT { r#type: INPUT_KEYBOARD, Anonymous: INPUT_0 { ki: KEYBDINPUT { wVk: key, dwFlags: flags, ..Default::default() } } }
}

#[tauri::command]
pub async fn act(window: tauri::WebviewWindow, name: String) -> Result<(), String> {
    if name == "lock" {
        // SAFETY: takes nothing; Windows locks the PC as Win+L does.
        return unsafe { LockWorkStation() }.map_err(|e| e.to_string());
    }
    let keys = keys_of(&name).ok_or(format!("There is no action {name}."))?;
    crate::summon::clear_way(&window);
    let inputs: Vec<INPUT> = strokes(keys).into_iter().map(input).collect();
    // SAFETY: the list outlives the call, and its item size is given.
    let sent = unsafe { SendInput(&inputs, size_of::<INPUT>() as i32) };
    if sent as usize == inputs.len() { Ok(()) } else { Err("Windows did not take the keys.".into()) }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn every_key_that_goes_down_comes_up_again_the_last_one_first() {
        assert_eq!(strokes(&[VK_LWIN, VK_D]), [(VK_LWIN, false), (VK_D, false), (VK_D, true), (VK_LWIN, true)]);
    }

    #[test]
    fn an_unknown_action_presses_nothing() {
        assert_eq!(keys_of("format"), None);
        assert_eq!(keys_of("desktop"), Some(&[VK_LWIN, VK_D][..]));
    }
}
