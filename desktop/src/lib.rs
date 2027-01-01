// SPDX-License-Identifier: AGPL-3.0-only
//
// Nosilence desktop app (ADR 0008): a Tauri window that runs the client built
// into the app (client/dist-desktop), plus what a browser cannot do:
//
// * keep the session token in the OS credential store,
// * sign in with Google through the system browser (RFC 8252 loopback + PKCE),
// * live in the system tray, so closing the window does not end a call.

mod games;
mod preview;
mod ptt;
mod stage;

use base64::Engine;
use base64::engine::general_purpose::URL_SAFE_NO_PAD;
use serde::Serialize;
use sha2::{Digest, Sha256};
use std::time::Duration;
use tauri::menu::{Menu, MenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{AppHandle, Emitter, Manager, WindowEvent};
use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::net::{TcpListener, TcpStream};

const KEYRING_SERVICE: &str = "app.nosilence.desktop";
const KEYRING_USER: &str = "session";
const SIGN_IN_TIMEOUT: Duration = Duration::from_secs(5 * 60);
/// A browser that opened a connection says what it wants at once.
const REQUEST_TIMEOUT: Duration = Duration::from_secs(10);

/// Ends the Google sign-in that is waiting for the browser (the user closed it).
/// Starting another sign-in drops the previous sender, which ends that wait too.
static CANCEL_SIGN_IN: std::sync::Mutex<Option<tokio::sync::oneshot::Sender<()>>> =
    std::sync::Mutex::new(None);
/// How long the client may take to leave a call cleanly before the app quits anyway.
const QUIT_GRACE: Duration = Duration::from_millis(1500);

fn token_entry() -> Result<keyring::Entry, String> {
    keyring::Entry::new(KEYRING_SERVICE, KEYRING_USER).map_err(|e| e.to_string())
}

#[tauri::command]
fn load_token() -> Result<Option<String>, String> {
    match token_entry()?.get_password() {
        Ok(token) => Ok(Some(token)),
        Err(keyring::Error::NoEntry) => Ok(None),
        Err(e) => Err(e.to_string()),
    }
}

#[tauri::command]
fn store_token(token: String) -> Result<(), String> {
    token_entry()?
        .set_password(&token)
        .map_err(|e| e.to_string())
}

#[tauri::command]
fn clear_token() -> Result<(), String> {
    match token_entry()?.delete_credential() {
        Ok(()) | Err(keyring::Error::NoEntry) => Ok(()),
        Err(e) => Err(e.to_string()),
    }
}

#[derive(Serialize)]
#[serde(untagged)]
enum GoogleResult {
    /// The one-time code from the server and the verifier that redeems it.
    Code {
        code: String,
        verifier: String,
    },
    Error {
        error: String,
    },
}

/// Opens Google sign-in in the system browser and waits for the server to send
/// the browser back to our loopback listener with a one-time code.
#[tauri::command]
async fn google_sign_in(app: AppHandle, api_origin: String) -> Result<GoogleResult, String> {
    if !(api_origin.starts_with("http://") || api_origin.starts_with("https://")) {
        return Err("invalid server address".into());
    }

    let mut random = [0u8; 32];
    getrandom::fill(&mut random).map_err(|e| e.to_string())?;
    let verifier = URL_SAFE_NO_PAD.encode(random);
    let challenge = URL_SAFE_NO_PAD.encode(Sha256::digest(verifier.as_bytes()));

    // Loopback only, any free port, one sign-in at a time.
    let listener = TcpListener::bind("127.0.0.1:0")
        .await
        .map_err(|e| e.to_string())?;
    let port = listener.local_addr().map_err(|e| e.to_string())?.port();
    let url =
        format!("{api_origin}/api/auth/google?desktop_port={port}&desktop_challenge={challenge}");
    open::that(&url).map_err(|e| e.to_string())?;

    let (cancel, cancelled) = tokio::sync::oneshot::channel();
    if let Ok(mut slot) = CANCEL_SIGN_IN.lock() {
        *slot = Some(cancel);
    }
    let result = tokio::select! {
        waited = tokio::time::timeout(SIGN_IN_TIMEOUT, wait_for_callback(&listener, &challenge)) =>
            waited.unwrap_or_else(|_| Ok(Query::error("timeout")))?,
        _ = cancelled => return Ok(GoogleResult::Error { error: "cancelled".into() }),
    };

    // Bring the app back in front of the browser.
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.unminimize();
        let _ = window.show();
        let _ = window.set_focus();
    }

    Ok(match result.code {
        Some(code) => GoogleResult::Code { code, verifier },
        None => GoogleResult::Error {
            error: result.error.unwrap_or_else(|| "google".into()),
        },
    })
}

/// Opens a link from a message in the system browser (ADR 0035). Only web
/// addresses: never files, other programs or other schemes.
#[tauri::command]
fn open_link(url: String) -> Result<(), String> {
    let web = url.starts_with("https://") || url.starts_with("http://");
    if !web || url.len() > 2048 || url.chars().any(|c| c.is_whitespace() || c.is_control()) {
        return Err("not a web address".into());
    }
    open::that(&url).map_err(|e| e.to_string())
}

/// The user gave up on the browser: stop waiting and close the loopback listener.
#[tauri::command]
fn cancel_google_sign_in() {
    if let Some(cancel) = CANCEL_SIGN_IN.lock().ok().and_then(|mut slot| slot.take()) {
        let _ = cancel.send(());
    }
}

#[derive(Default, Debug)]
struct Query {
    code: Option<String>,
    error: Option<String>,
}

impl Query {
    fn error(code: &str) -> Self {
        Query {
            error: Some(code.into()),
            ..Default::default()
        }
    }
}

/// Waits for the browser's request to /callback. Every connection is heard on
/// its own: browsers open some ahead and say nothing on them, and one of those
/// must not keep the others waiting (ADR 0207).
async fn wait_for_callback(listener: &TcpListener, challenge: &str) -> Result<Query, String> {
    let (found, mut answer) = tokio::sync::mpsc::channel(1);
    loop {
        tokio::select! {
            Some(query) = answer.recv() => return Ok(query),
            accepted = listener.accept() => {
                let (stream, _) = accepted.map_err(|e| e.to_string())?;
                let (found, challenge) = (found.clone(), challenge.to_string());
                tauri::async_runtime::spawn(async move {
                    let heard = tokio::time::timeout(REQUEST_TIMEOUT, hear(stream, &challenge));
                    if let Ok(Some(query)) = heard.await {
                        let _ = found.send(query).await;
                    }
                });
            }
        }
    }
}

/// Answers one request; the result if it is the sign-in's own.
async fn hear(mut stream: TcpStream, challenge: &str) -> Option<Query> {
    let mut request = Vec::new();
    let mut buffer = [0u8; 2048];
    while !request.contains(&b'\n') && request.len() < 8192 {
        match stream.read(&mut buffer).await {
            Ok(n) if n > 0 => request.extend_from_slice(&buffer[..n]),
            _ => break,
        }
    }
    let query = callback(&String::from_utf8_lossy(&request), challenge);
    let response = if query.is_some() {
        let body = "<!doctype html><meta charset=utf-8><title>Nosilence</title>\
            <p style=\"font:16px system-ui;margin:2rem\">You can close this tab and return to Nosilence.</p>";
        format!(
            "HTTP/1.1 200 OK\r\nContent-Type: text/html; charset=utf-8\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{body}",
            body.len()
        )
    } else {
        "HTTP/1.1 404 Not Found\r\nContent-Length: 0\r\nConnection: close\r\n\r\n".into()
    };
    let _ = stream.write_all(response.as_bytes()).await;
    query
}

/// What a request to /callback brings. Any page in the browser can reach a
/// local port; only our server knows this sign-in's challenge, and sends it
/// back as `state`. Anything else does not end the wait (ADR 0207).
fn callback(request: &str, challenge: &str) -> Option<Query> {
    let target = request.lines().next()?.split_whitespace().nth(1)?;
    let mut query = Query::default();
    let mut state = None;
    for (key, value) in form_urlencoded::parse(target.strip_prefix("/callback?")?.as_bytes()) {
        match key.as_ref() {
            "code" => query.code = Some(value.into_owned()),
            "error" => query.error = Some(value.into_owned()),
            "state" => state = Some(value.into_owned()),
            _ => {}
        }
    }
    (state.as_deref() == Some(challenge)).then_some(query)
}

/// The app's window shows the app and nothing else: a page from elsewhere in
/// it would look like ours (ADR 0207). Links go to the browser (`open_link`).
fn is_own_page(url: &tauri::Url) -> bool {
    match url.scheme() {
        "tauri" => true,
        "about" => url.path() == "blank",
        // The app's own files, made in the page (saved pictures and the like).
        "blob" => url.path().parse().is_ok_and(|inner| is_own_page(&inner)),
        "http" | "https" => {
            url.host_str() == Some("tauri.localhost")
                || (tauri::is_dev()
                    && url.host_str() == Some("127.0.0.1")
                    && url.port() == Some(5174))
        }
        _ => false,
    }
}

/// Quit from the tray: let the client leave a call cleanly first (so the others
/// see us go at once instead of after LiveKit's timeout), then exit.
#[tauri::command]
fn request_quit(app: AppHandle) {
    let _ = app.emit("quit-requested", ());
    std::thread::spawn(move || {
        std::thread::sleep(QUIT_GRACE);
        app.exit(0);
    });
}

/// The client finished cleaning up.
#[tauri::command]
fn quit_now(app: AppHandle) {
    app.exit(0);
}

/// The window came out of the tray for a ringing call (ADR 0129): it goes
/// back there if the ring ends before the user opened it.
static SHOWN_FOR_RING: std::sync::atomic::AtomicBool = std::sync::atomic::AtomicBool::new(false);

const TRAY_ID: &str = "main";

/// A call rings (ADR 0129): the taskbar button flashes until the window is
/// used, without taking the focus. From the tray the window comes back
/// minimised, so there is a button to flash. The tray's tooltip says who
/// calls. `None`: the ring is over, and all of it is undone.
#[tauri::command]
fn call_ringing(app: AppHandle, text: Option<String>) {
    use std::sync::atomic::Ordering;
    use tauri::UserAttentionType;
    let Some(window) = app.get_webview_window("main") else {
        return;
    };
    let tray = app.tray_by_id(TRAY_ID);
    match text {
        Some(text) => {
            if let Some(tray) = &tray {
                let _ = tray.set_tooltip(Some(format!("Nosilence: {text}")));
            }
            if window.is_focused().unwrap_or(false) {
                return;
            }
            if !window.is_visible().unwrap_or(true) {
                show_minimised_quietly(&window);
                SHOWN_FOR_RING.store(true, Ordering::SeqCst);
            }
            let _ = window.request_user_attention(Some(UserAttentionType::Critical));
        }
        None => {
            if let Some(tray) = &tray {
                let _ = tray.set_tooltip(Some("Nosilence"));
            }
            let _ = window.request_user_attention(None);
            if SHOWN_FOR_RING.swap(false, Ordering::SeqCst)
                && window.is_minimized().unwrap_or(false)
            {
                let _ = window.hide();
            }
        }
    }
}

/// Shows the window minimised and without activating it, so whatever the
/// user does goes on (Windows: SW_SHOWMINNOACTIVE).
#[cfg(windows)]
fn show_minimised_quietly(window: &tauri::WebviewWindow) {
    use windows_sys::Win32::UI::WindowsAndMessaging::{SW_SHOWMINNOACTIVE, ShowWindow};
    if let Ok(hwnd) = window.hwnd() {
        // SAFETY: the handle is this process's own live window.
        unsafe {
            ShowWindow(hwnd.0 as _, SW_SHOWMINNOACTIVE);
        }
    }
}

#[cfg(not(windows))]
fn show_minimised_quietly(window: &tauri::WebviewWindow) {
    let _ = window.minimize();
}

fn show_main(app: &AppHandle) {
    SHOWN_FOR_RING.store(false, std::sync::atomic::Ordering::SeqCst);
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.unminimize();
        let _ = window.show();
        let _ = window.set_focus();
        stage::tell_away(app);
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        // One app at a time (ADR 0018): starting it again, or opening a
        // nosilence:// link, brings the running window forward; the deep-link
        // plugin hands the link to it. Must be the first plugin.
        .plugin(tauri_plugin_single_instance::init(|app, _argv, _cwd| {
            show_main(app)
        }))
        // The nosilence:// scheme is registered by the installer (tauri.conf.json),
        // never at run time: development builds leave the registry alone.
        .plugin(tauri_plugin_deep_link::init())
        // Signed updates from GitHub Releases, and restarting into them (ADR 0014).
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_process::init())
        .plugin(tauri_plugin_notification::init())
        .invoke_handler(tauri::generate_handler![
            load_token,
            store_token,
            clear_token,
            google_sign_in,
            cancel_google_sign_in,
            open_link,
            request_quit,
            quit_now,
            call_ringing,
            ptt::set_push_to_talk,
            stage::close_stage,
            stage::drag_stage,
            stage::shift_stage,
            games::steam_game,
            games::window_programs,
            preview::preview_page,
            preview::preview_image
        ])
        .setup(|app| {
            // Made here, not by the configuration alone, for its one say in
            // which windows the page may open (ADR 0166).
            let config = app.config().app.windows[0].clone();
            let handle = app.handle().clone();
            tauri::WebviewWindowBuilder::from_config(app.handle(), &config)?
                .on_navigation(is_own_page)
                .on_new_window(move |url, features| stage::open(&handle, url, features))
                // The page starts anew: a window it filled has nothing behind it.
                .on_page_load(|window, load| {
                    if load.event() == tauri::webview::PageLoadEvent::Started {
                        stage::close(window.app_handle());
                    }
                })
                .build()?;

            let show = MenuItem::with_id(app, "show", "Show Nosilence", true, None::<&str>)?;
            let quit = MenuItem::with_id(app, "quit", "Quit", true, None::<&str>)?;
            let menu = Menu::with_items(app, &[&show, &quit])?;
            TrayIconBuilder::with_id(TRAY_ID)
                .icon(app.default_window_icon().cloned().expect("app icon"))
                .tooltip("Nosilence")
                .menu(&menu)
                .show_menu_on_left_click(false)
                .on_menu_event(|app, event| match event.id.as_ref() {
                    "show" => show_main(app),
                    "quit" => request_quit(app.clone()),
                    _ => {}
                })
                .on_tray_icon_event(|tray, event| {
                    if let TrayIconEvent::Click {
                        button: MouseButton::Left,
                        button_state: MouseButtonState::Up,
                        ..
                    } = event
                    {
                        show_main(tray.app_handle());
                    }
                })
                .build(app)?;
            Ok(())
        })
        // Closing the window hides it to the tray, so a call keeps going.
        .on_window_event(|window, event| {
            if window.label() == stage::LABEL {
                return;
            }
            match event {
                WindowEvent::CloseRequested { api, .. } => {
                    api.prevent_close();
                    let _ = window.hide();
                    stage::tell_away(window.app_handle());
                }
                // Minimised and restored are changes of size to the system.
                WindowEvent::Resized(_) | WindowEvent::Focused(_) => {
                    stage::tell_away(window.app_handle())
                }
                _ => {}
            }
        })
        .run(tauri::generate_context!())
        .expect("error while running Nosilence");
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_the_sign_ins_own_callback_counts() {
        let get = |target: &str| callback(&format!("GET {target} HTTP/1.1\r\nHost: x\r\n"), "abc");
        let query = get("/callback?code=c1&state=abc").unwrap();
        assert_eq!(query.code.as_deref(), Some("c1"));
        assert_eq!(
            get("/callback?error=denied&state=abc")
                .unwrap()
                .error
                .as_deref(),
            Some("denied")
        );
        for other in [
            "/callback?error=denied",
            "/callback?code=c1&state=abd",
            "/favicon.ico",
            "/?state=abc",
        ] {
            assert!(get(other).is_none(), "{other}");
        }
        assert!(callback("", "abc").is_none());
    }

    #[test]
    fn a_silent_connection_does_not_hold_the_sign_in_up() {
        let result = tauri::async_runtime::block_on(async {
            let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
            let at = listener.local_addr().unwrap();
            let _silent = TcpStream::connect(at).await.unwrap();
            let browser = async {
                // In two pieces, as a network may bring it.
                let mut real = TcpStream::connect(at).await.unwrap();
                real.write_all(b"GET /callback?code=c1&st").await.unwrap();
                tokio::time::sleep(Duration::from_millis(50)).await;
                real.write_all(b"ate=abc HTTP/1.1\r\n\r\n").await.unwrap();
                let mut answer = String::new();
                let _ = real.read_to_string(&mut answer).await;
                answer
            };
            let wait =
                tokio::time::timeout(Duration::from_secs(2), wait_for_callback(&listener, "abc"));
            let (query, answer) = tokio::join!(wait, browser);
            assert!(answer.starts_with("HTTP/1.1 200"));
            query
        });
        assert_eq!(
            result.expect("in time").unwrap().code.as_deref(),
            Some("c1")
        );
    }

    #[test]
    fn the_window_shows_only_the_app() {
        for own in [
            "http://tauri.localhost/",
            "http://tauri.localhost/c/1",
            "tauri://localhost/",
            "about:blank",
            "blob:http://tauri.localhost/5f2c",
        ] {
            assert!(is_own_page(&own.parse().unwrap()), "{own}");
        }
        for other in [
            "https://example.com/",
            "http://tauri.localhost.evil.test/",
            "http://x:y@evil.test/",
            "blob:https://evil.test/5f2c",
            "data:text/html,x",
            "file:///C:/x.html",
            "javascript:alert(1)",
        ] {
            assert!(!is_own_page(&other.parse().unwrap()), "{other}");
        }
    }
}
