// SPDX-License-Identifier: AGPL-3.0-only
//
// The small stage outside the app (ADR 0166): the client opens one empty
// window with `window.open` and fills it itself, so the call, its keys and the
// player stay in the one page. The window stays over other programs.

use std::sync::atomic::{AtomicBool, Ordering};
use tauri::webview::{NewWindowFeatures, NewWindowResponse};
use tauri::{
    AppHandle, Emitter, LogicalSize, Manager, PhysicalPosition, Url, WebviewUrl, WebviewWindow,
    WebviewWindowBuilder, Wry,
};

pub const LABEL: &str = "stage";
/// Smallest size, and the gap to the screen's corner at first (logical pixels).
const LEAST: (f64, f64) = (240.0, 135.0);
const GAP: f64 = 24.0;

/// Only our own empty page: never an address, whoever asks.
fn is_stage(url: &Url) -> bool {
    url.as_str() == "about:blank"
}

pub fn open(app: &AppHandle, url: Url, features: NewWindowFeatures) -> NewWindowResponse<Wry> {
    if !is_stage(&url) || app.get_webview_window(LABEL).is_some() {
        return NewWindowResponse::Deny;
    }
    let placed = features.position().is_some();
    // Opened by itself while the user is elsewhere (ADR 0181): the keyboard
    // stays where it is, in a game for example.
    let away = is_away(app);
    let built = WebviewWindowBuilder::new(app, LABEL, WebviewUrl::External(url))
        .window_features(features)
        .title("Nosilence")
        .decorations(false)
        .always_on_top(true)
        .skip_taskbar(true)
        .focused(!away)
        .maximizable(false)
        .minimizable(false)
        .min_inner_size(LEAST.0, LEAST.1)
        .build();
    match built {
        Ok(window) => {
            if placed {
                without_frame(&window);
            }
            if !placed || !on_a_screen(&window) {
                to_corner(app, &window);
            }
            NewWindowResponse::Create { window }
        }
        Err(_) => NewWindowResponse::Deny,
    }
}

/// Whether the page was last told that the app is out of sight.
static AWAY: AtomicBool = AtomicBool::new(false);

/// The app's window is minimised or in the tray.
fn is_away(app: &AppHandle) -> bool {
    app.get_webview_window("main").is_some_and(|main| {
        main.is_minimized().unwrap_or(false) || !main.is_visible().unwrap_or(true)
    })
}

/// Tells the page when the app goes out of sight and when it is back
/// (ADR 0181). Called after anything that may have changed it.
pub fn tell_away(app: &AppHandle) {
    let away = is_away(app);
    if AWAY.swap(away, Ordering::SeqCst) != away {
        let _ = app.emit_to("main", "window-away", away);
    }
}

/// The page remembers where the picture was, not the invisible frame Windows
/// puts around it: without this it would move by that much at every opening.
fn without_frame(window: &WebviewWindow) {
    if let (Ok(outer), Ok(inner)) = (window.outer_position(), window.inner_position()) {
        let _ = window.set_position(PhysicalPosition::new(
            2 * outer.x - inner.x,
            2 * outer.y - inner.y,
        ));
    }
}

/// Its middle is on a screen: one it was left on may be gone since.
fn on_a_screen(window: &WebviewWindow) -> bool {
    let (Ok(at), Ok(size), Ok(screens)) = (
        window.outer_position(),
        window.outer_size(),
        window.available_monitors(),
    ) else {
        return false;
    };
    let x = at.x + size.width as i32 / 2;
    let y = at.y + size.height as i32 / 2;
    screens.iter().any(|s| {
        let (p, d) = (s.position(), s.size());
        x >= p.x && y >= p.y && x < p.x + d.width as i32 && y < p.y + d.height as i32
    })
}

/// The bottom right of the screen the app is on, off the taskbar.
fn to_corner(app: &AppHandle, window: &WebviewWindow) {
    let screen = app
        .get_webview_window("main")
        .and_then(|main| main.current_monitor().ok().flatten())
        .or_else(|| window.primary_monitor().ok().flatten());
    if let (Some(screen), Ok(size)) = (screen, window.outer_size()) {
        let area = screen.work_area();
        let gap = (GAP * screen.scale_factor()) as i32;
        let _ = window.set_position(PhysicalPosition::new(
            area.position.x + area.size.width as i32 - size.width as i32 - gap,
            area.position.y + area.size.height as i32 - size.height as i32 - gap,
        ));
    }
}

/// The window follows the pointer, pressed on the picture's header.
#[tauri::command]
pub fn drag_stage(app: AppHandle) {
    if let Some(window) = app.get_webview_window(LABEL) {
        let _ = window.start_dragging();
    }
}

/// Moved, or made larger or smaller, from the keyboard (logical pixels).
#[tauri::command]
pub fn shift_stage(app: AppHandle, x: f64, y: f64, resize: bool) {
    let Some(window) = app.get_webview_window(LABEL) else {
        return;
    };
    let scale = window.scale_factor().unwrap_or(1.0);
    if resize {
        if let Ok(size) = window.inner_size() {
            let size = size.to_logical::<f64>(scale);
            let _ = window.set_size(LogicalSize::new(
                (size.width + x).max(LEAST.0),
                (size.height + y).max(LEAST.1),
            ));
        }
    } else if let Ok(at) = window.outer_position() {
        let to = PhysicalPosition::new(at.x + (x * scale) as i32, at.y + (y * scale) as i32);
        let _ = window.set_position(to);
        // Never off every screen, where no key would find it again.
        if !on_a_screen(&window) {
            let _ = window.set_position(at);
        }
    }
}

/// `window.close()` ends the page but not the window around it. `show`: the
/// app comes forward, as what was outside goes on in it.
#[tauri::command]
pub fn close_stage(app: AppHandle, show: bool) {
    close(&app);
    if show {
        crate::show_main(&app);
    }
}

pub fn close(app: &AppHandle) {
    if let Some(window) = app.get_webview_window(LABEL) {
        let _ = window.destroy();
    }
}

#[cfg(test)]
mod tests {
    use super::is_stage;

    #[test]
    fn only_the_empty_page_opens() {
        assert!(is_stage(&"about:blank".parse().unwrap()));
        for other in [
            "https://example.com/",
            "http://tauri.localhost/",
            "about:blank#x",
            "data:text/html,x",
            "file:///C:/x.html",
        ] {
            assert!(!is_stage(&other.parse().unwrap()), "{other}");
        }
    }
}
