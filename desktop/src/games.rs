// SPDX-License-Identifier: AGPL-3.0-only
//! The game being played (ADR 0117), looked up only when the client asks.
//!
//! - Steam writes the id of the game it is running to the registry
//!   (`HKCU\Software\Valve\Steam\RunningAppID`) and each installed game's name
//!   to a manifest in its library (`steamapps/appmanifest_<id>.acf`), so Steam
//!   games need no list of ours.
//! - Other games the user adds from the programs that have a window open now:
//!   `window_programs` lists them (file name and window title), and the client
//!   matches its own list against them.
//!
//! Nothing here leaves the device: the client sends the server only the name
//! of the game, and only when the user chose to show it.

use serde::Serialize;

/// A program with a visible window: its file name ("game.exe") and a title.
#[derive(Serialize, Debug, PartialEq)]
pub struct Program {
    pub exe: String,
    pub title: String,
}

/// The name of the game Steam is running now, if any.
#[tauri::command(async)]
pub fn steam_game() -> Option<String> {
    platform::steam_game()
}

/// Programs with a visible window, one per file name, by title.
#[tauri::command(async)]
pub fn window_programs() -> Vec<Program> {
    let mut programs: Vec<Program> = Vec::new();
    for p in platform::windows() {
        let exe = p.exe.to_lowercase();
        if SHELL.contains(&exe.as_str()) || programs.iter().any(|q| q.exe.to_lowercase() == exe) {
            continue;
        }
        programs.push(p);
    }
    programs.sort_by_key(|p| p.title.to_lowercase());
    programs
}

/// Parts of Windows itself that have windows, never games.
const SHELL: &[&str] = &[
    "explorer.exe",
    "applicationframehost.exe",
    "textinputhost.exe",
    "systemsettings.exe",
    "shellexperiencehost.exe",
    "searchhost.exe",
    "startmenuexperiencehost.exe",
    "lockapp.exe",
];

/// The quoted strings of one line of Valve's text format: `"name"  "Game"`.
fn vdf_strings(line: &str) -> Vec<String> {
    let mut out = Vec::new();
    let mut chars = line.chars();
    while let Some(c) = chars.next() {
        if c != '"' {
            continue;
        }
        let mut s = String::new();
        while let Some(c) = chars.next() {
            match c {
                '"' => break,
                '\\' => {
                    if let Some(next) = chars.next() {
                        s.push(next);
                    }
                }
                _ => s.push(c),
            }
        }
        out.push(s);
    }
    out
}

/// The value of a key in a Valve text file, the first one found.
fn vdf_value(text: &str, key: &str) -> Option<String> {
    text.lines()
        .find_map(|line| match vdf_strings(line).as_slice() {
            [k, v] if k.eq_ignore_ascii_case(key) => Some(v.clone()),
            _ => None,
        })
}

/// Every library folder Steam lists (`libraryfolders.vdf`), with its own.
fn library_paths(steam: &str, folders: &str) -> Vec<String> {
    let mut paths = vec![steam.to_string()];
    for line in folders.lines() {
        if let [k, v] = vdf_strings(line).as_slice()
            && k.eq_ignore_ascii_case("path")
            && !paths.iter().any(|p| p.eq_ignore_ascii_case(v))
        {
            paths.push(v.clone());
        }
    }
    paths
}

/// The name of an installed Steam game, read from its library's manifest.
#[cfg_attr(not(windows), allow(dead_code))]
fn steam_game_name(steam: &str, app_id: u32) -> Option<String> {
    let steamapps = std::path::Path::new(steam).join("steamapps");
    let folders = std::fs::read_to_string(steamapps.join("libraryfolders.vdf")).unwrap_or_default();
    library_paths(steam, &folders).iter().find_map(|lib| {
        let manifest = std::path::Path::new(lib)
            .join("steamapps")
            .join(format!("appmanifest_{app_id}.acf"));
        let text = std::fs::read_to_string(manifest).ok()?;
        vdf_value(&text, "name").filter(|n| !n.trim().is_empty())
    })
}

#[cfg(windows)]
mod platform {
    use super::Program;
    use windows_sys::Win32::Foundation::{CloseHandle, HWND, LPARAM};
    use windows_sys::Win32::System::Registry::{
        HKEY_CURRENT_USER, RRF_RT_REG_DWORD, RRF_RT_REG_SZ, RegGetValueW,
    };
    use windows_sys::Win32::System::Threading::{
        GetCurrentProcessId, OpenProcess, PROCESS_NAME_WIN32, PROCESS_QUERY_LIMITED_INFORMATION,
        QueryFullProcessImageNameW,
    };
    use windows_sys::Win32::UI::WindowsAndMessaging::{
        EnumWindows, GWL_EXSTYLE, GetWindowLongW, GetWindowTextW, GetWindowThreadProcessId,
        IsWindowVisible, WS_EX_TOOLWINDOW,
    };

    fn wide(s: &str) -> Vec<u16> {
        s.encode_utf16().chain(std::iter::once(0)).collect()
    }

    const STEAM_KEY: &str = "Software\\Valve\\Steam";

    fn registry_dword(key: &str, value: &str) -> Option<u32> {
        let (key, value) = (wide(key), wide(value));
        let mut data: u32 = 0;
        let mut size = std::mem::size_of::<u32>() as u32;
        // SAFETY: the buffers outlive the call and `size` is the data's size.
        let err = unsafe {
            RegGetValueW(
                HKEY_CURRENT_USER,
                key.as_ptr(),
                value.as_ptr(),
                RRF_RT_REG_DWORD,
                std::ptr::null_mut(),
                (&mut data as *mut u32).cast(),
                &mut size,
            )
        };
        (err == 0).then_some(data)
    }

    fn registry_string(key: &str, value: &str) -> Option<String> {
        let (key, value) = (wide(key), wide(value));
        let mut buf = vec![0u16; 1024];
        let mut size = (buf.len() * 2) as u32;
        // SAFETY: `size` is the buffer's size in bytes; the value is truncated otherwise.
        let err = unsafe {
            RegGetValueW(
                HKEY_CURRENT_USER,
                key.as_ptr(),
                value.as_ptr(),
                RRF_RT_REG_SZ,
                std::ptr::null_mut(),
                buf.as_mut_ptr().cast(),
                &mut size,
            )
        };
        if err != 0 {
            return None;
        }
        let len = buf.iter().position(|&c| c == 0).unwrap_or(buf.len());
        Some(String::from_utf16_lossy(&buf[..len]))
    }

    pub fn steam_game() -> Option<String> {
        let id = registry_dword(STEAM_KEY, "RunningAppID").filter(|&id| id != 0)?;
        let steam = registry_string(STEAM_KEY, "SteamPath")?;
        super::steam_game_name(&steam, id)
    }

    fn exe_name(pid: u32) -> Option<String> {
        // SAFETY: a handle opened here is closed below; the buffer outlives the call.
        unsafe {
            let process = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, 0, pid);
            if process.is_null() {
                return None;
            }
            let mut buf = [0u16; 1024];
            let mut len = buf.len() as u32;
            let ok =
                QueryFullProcessImageNameW(process, PROCESS_NAME_WIN32, buf.as_mut_ptr(), &mut len);
            CloseHandle(process);
            if ok == 0 {
                return None;
            }
            let path = String::from_utf16_lossy(&buf[..len as usize]);
            path.rsplit(['\\', '/']).next().map(str::to_string)
        }
    }

    unsafe extern "system" fn each_window(hwnd: HWND, found: LPARAM) -> i32 {
        // SAFETY: `found` is the Vec passed to EnumWindows below, alive during it.
        let found = unsafe { &mut *(found as *mut Vec<(u32, String)>) };
        unsafe {
            if IsWindowVisible(hwnd) == 0
                || GetWindowLongW(hwnd, GWL_EXSTYLE) as u32 & WS_EX_TOOLWINDOW != 0
            {
                return 1;
            }
            let mut buf = [0u16; 256];
            let len = GetWindowTextW(hwnd, buf.as_mut_ptr(), buf.len() as i32);
            if len <= 0 {
                return 1;
            }
            let mut pid = 0u32;
            GetWindowThreadProcessId(hwnd, &mut pid);
            found.push((pid, String::from_utf16_lossy(&buf[..len as usize])));
        }
        1
    }

    pub fn windows() -> Vec<Program> {
        let mut found: Vec<(u32, String)> = Vec::new();
        // SAFETY: the callback only runs during this call, while `found` lives.
        unsafe { EnumWindows(Some(each_window), &mut found as *mut _ as LPARAM) };
        let me = unsafe { GetCurrentProcessId() };
        found
            .into_iter()
            .filter(|(pid, _)| *pid != me)
            .filter_map(|(pid, title)| {
                Some(Program {
                    exe: exe_name(pid)?,
                    title,
                })
            })
            .collect()
    }
}

#[cfg(not(windows))]
mod platform {
    use super::Program;

    pub fn steam_game() -> Option<String> {
        None
    }

    pub fn windows() -> Vec<Program> {
        Vec::new()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reads_valve_text() {
        let manifest = "\"AppState\"\n{\n\t\"appid\"\t\t\"413150\"\n\t\"name\"\t\t\"Stardew \\\"Valley\\\"\"\n}";
        assert_eq!(
            vdf_value(manifest, "name").as_deref(),
            Some("Stardew \"Valley\"")
        );
        assert_eq!(vdf_value(manifest, "missing"), None);
    }

    #[test]
    fn lists_steam_libraries_once() {
        let folders = "\"libraryfolders\"\n{\n\t\"0\"\n\t{\n\t\t\"path\"\t\t\"C:\\\\Program Files (x86)\\\\Steam\"\n\t}\n\t\"1\"\n\t{\n\t\t\"path\"\t\t\"D:\\\\SteamLibrary\"\n\t}\n}";
        assert_eq!(
            library_paths("c:\\program files (x86)\\steam", folders),
            vec!["c:\\program files (x86)\\steam", "D:\\SteamLibrary"]
        );
    }

    #[test]
    fn finds_a_game_in_a_library() {
        let dir = std::env::temp_dir().join(format!("nosilence-steam-{}", std::process::id()));
        let lib = dir.join("lib");
        std::fs::create_dir_all(dir.join("steamapps")).unwrap();
        std::fs::create_dir_all(lib.join("steamapps")).unwrap();
        let folders = format!(
            "\"path\"\t\"{}\"",
            lib.display().to_string().replace('\\', "\\\\")
        );
        std::fs::write(dir.join("steamapps/libraryfolders.vdf"), folders).unwrap();
        std::fs::write(
            lib.join("steamapps/appmanifest_7.acf"),
            "\"name\"\t\"Seven\"",
        )
        .unwrap();
        let steam = dir.display().to_string();
        assert_eq!(steam_game_name(&steam, 7).as_deref(), Some("Seven"));
        assert_eq!(steam_game_name(&steam, 8), None);
        std::fs::remove_dir_all(dir).unwrap();
    }
}
