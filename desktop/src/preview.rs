// SPDX-License-Identifier: AGPL-3.0-only
//! Link previews (ADR 0041): the desktop app fetches the start of a page, or
//! a picture, itself; the web app asks the server instead. Only `https` to
//! public addresses: every name is resolved here and refused if any of its
//! addresses is private or local, and the connection goes to the checked
//! addresses only. At most 3 redirects, each checked again.

use base64::Engine;
use reqwest::dns::{Addrs, Name, Resolve, Resolving};
use reqwest::{Url, redirect};
use serde::Serialize;
use std::net::{IpAddr, Ipv4Addr, Ipv6Addr, SocketAddr};
use std::sync::{Arc, OnceLock};
use std::time::Duration;

// Some pages put their card's tags late (YouTube's start near 830 KB): read
// up to 2 MB, and stop once the head has ended.
const PAGE_BYTES: usize = 2 * 1024 * 1024;
const IMAGE_BYTES: usize = 3 * 1024 * 1024;
const IMAGE_TYPES: [&str; 4] = ["image/png", "image/jpeg", "image/gif", "image/webp"];
const MAX_URL: usize = 2000;

/// Whether an address is on the public internet (not private, local or reserved).
pub fn is_public(ip: IpAddr) -> bool {
    match ip {
        IpAddr::V4(v4) => public_v4(v4),
        IpAddr::V6(v6) => match v6.to_ipv4_mapped() {
            Some(v4) => public_v4(v4),
            None => public_v6(v6),
        },
    }
}

fn public_v4(ip: Ipv4Addr) -> bool {
    let [a, b, c, _] = ip.octets();
    !(a == 0
        || a == 10
        || a == 127
        || a >= 224
        || (a == 100 && (64..=127).contains(&b))
        || (a == 169 && b == 254)
        || (a == 172 && (16..=31).contains(&b))
        || (a == 192 && b == 168)
        || (a == 192 && b == 0 && (c == 0 || c == 2))
        || (a == 198 && (b == 18 || b == 19))
        || (a == 198 && b == 51 && c == 100)
        || (a == 203 && b == 0 && c == 113))
}

fn public_v6(ip: Ipv6Addr) -> bool {
    let s = ip.segments();
    !(ip.is_unspecified()
        || ip.is_loopback()
        || s[0] & 0xfe00 == 0xfc00
        || s[0] & 0xffc0 == 0xfe80
        || s[0] & 0xffc0 == 0xfec0
        || s[0] & 0xff00 == 0xff00
        || (s[0] == 0x2001 && s[1] == 0x0db8)
        // Tunnels (Teredo, 6to4) carry an IPv4 address that may be private,
        // as on the server (ADR 0149).
        || (s[0] == 0x2001 && s[1] == 0)
        || (s[0] == 0x2001 && s[1] == 2 && s[2] == 0)
        || s[0] == 0x2002
        || (s[0] == 0x0064 && s[1] == 0xff9b)
        || (s[0] == 0x0100 && s[1] == 0 && s[2] == 0 && s[3] == 0)
        || s[0] == 0)
}

/// An `https` link without user info, on the default port.
pub fn check_url(url: &str) -> Result<Url, String> {
    if url.len() > MAX_URL {
        return Err("bad link".into());
    }
    let parsed = Url::parse(url).map_err(|_| "bad link".to_string())?;
    let ok = parsed.scheme() == "https"
        && parsed.username().is_empty()
        && parsed.password().is_none()
        && parsed.port().is_none()
        && parsed.host().is_some();
    if !ok {
        return Err("bad link".into());
    }
    // An address written in the link skips the resolver: check it here.
    match parsed.host() {
        Some(url::Host::Ipv4(ip)) if !is_public(IpAddr::V4(ip)) => Err("not public".into()),
        Some(url::Host::Ipv6(ip)) if !is_public(IpAddr::V6(ip)) => Err("not public".into()),
        _ => Ok(parsed),
    }
}

/// Resolves names and refuses any that has a private or local address.
struct PublicOnly;

impl Resolve for PublicOnly {
    fn resolve(&self, name: Name) -> Resolving {
        Box::pin(async move {
            let addrs: Vec<SocketAddr> = tokio::net::lookup_host((name.as_str(), 443))
                .await?
                .collect();
            if addrs.is_empty() || !addrs.iter().all(|a| is_public(a.ip())) {
                return Err("not public".into());
            }
            Ok(Box::new(addrs.into_iter()) as Addrs)
        })
    }
}

fn client() -> Result<&'static reqwest::Client, String> {
    static CLIENT: OnceLock<Result<reqwest::Client, String>> = OnceLock::new();
    CLIENT
        .get_or_init(|| {
            let _ = rustls::crypto::ring::default_provider().install_default();
            reqwest::Client::builder()
                .dns_resolver(Arc::new(PublicOnly))
                .redirect(redirect::Policy::custom(|attempt| {
                    if attempt.previous().len() >= 3 {
                        attempt.error("too many redirects")
                    } else if check_url(attempt.url().as_str()).is_err() {
                        attempt.stop()
                    } else {
                        attempt.follow()
                    }
                }))
                .connect_timeout(Duration::from_secs(5))
                .timeout(Duration::from_secs(10))
                .user_agent("Mozilla/5.0 (compatible; Nosilence link preview)")
                .build()
                .map_err(|e| e.to_string())
        })
        .as_ref()
        .map_err(|e| e.clone())
}

/// Whether a piece of a page closes its head (a tag split across two pieces
/// only reads on, to the limit).
fn head_ended(chunk: &[u8]) -> bool {
    chunk.windows(7).any(|w| w.eq_ignore_ascii_case(b"</head>"))
}

/// The body, at most `limit` bytes; `cut` keeps the start of a longer one.
async fn get(
    url: &str,
    accept: &str,
    limit: usize,
    cut: bool,
) -> Result<(String, String, Vec<u8>), String> {
    let url = check_url(url)?;
    let mut res = client()?
        .get(url)
        .header("accept", accept)
        .send()
        .await
        .map_err(|_| "fetch failed".to_string())?;
    if res.status() != reqwest::StatusCode::OK {
        return Err("fetch failed".into());
    }
    let final_url = res.url().to_string();
    let kind = res
        .headers()
        .get("content-type")
        .and_then(|v| v.to_str().ok())
        .and_then(|v| v.split(';').next())
        .map(|v| v.trim().to_ascii_lowercase())
        .unwrap_or_default();
    let mut body = Vec::new();
    while let Some(chunk) = res.chunk().await.map_err(|_| "fetch failed".to_string())? {
        if body.len() + chunk.len() > limit {
            if !cut {
                return Err("too big".into());
            }
            body.extend_from_slice(&chunk[..limit - body.len()]);
            break;
        }
        body.extend_from_slice(&chunk);
        if cut && head_ended(&chunk) {
            break;
        }
    }
    Ok((final_url, kind, body))
}

#[derive(Serialize)]
pub struct Page {
    url: String,
    html: String,
}

/// The start of a page, for the app to read the card from.
#[tauri::command]
pub async fn preview_page(url: String) -> Result<Page, String> {
    let (url, kind, body) = get(&url, "text/html,application/xhtml+xml", PAGE_BYTES, true).await?;
    if kind != "text/html" && kind != "application/xhtml+xml" {
        return Err("not a page".into());
    }
    Ok(Page {
        url,
        html: String::from_utf8_lossy(&body).into_owned(),
    })
}

#[derive(Serialize)]
pub struct Picture {
    #[serde(rename = "type")]
    kind: String,
    /// The bytes, Base64.
    data: String,
}

/// A picture for a preview's card.
#[tauri::command]
pub async fn preview_image(url: String) -> Result<Picture, String> {
    let (_, kind, body) = get(&url, &IMAGE_TYPES.join(","), IMAGE_BYTES, false).await?;
    if !IMAGE_TYPES.contains(&kind.as_str()) {
        return Err("not a picture".into());
    }
    Ok(Picture {
        kind,
        data: base64::engine::general_purpose::STANDARD.encode(body),
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_public_addresses() {
        for ip in [
            "10.0.0.1",
            "127.0.0.1",
            "172.16.0.1",
            "192.168.1.1",
            "169.254.169.254",
            "100.64.0.1",
            "0.0.0.0",
            "224.0.0.1",
            "::1",
            "::",
            "fc00::1",
            "fe80::1",
            "::ffff:127.0.0.1",
            "2001:db8::1",
            "2002:7f00:1::",
            "2001:0:7f00:1::1",
            "fec0::1",
            "100::1",
        ] {
            assert!(!is_public(ip.parse().unwrap()), "{ip}");
        }
        for ip in ["93.184.216.34", "1.1.1.1", "172.32.0.1", "2606:4700::1"] {
            assert!(is_public(ip.parse().unwrap()), "{ip}");
        }
    }

    // Reaches the internet: run by hand (`cargo test -- --ignored`).
    #[test]
    #[ignore]
    fn fetches_a_real_page_and_refuses_local_names() {
        let page = tauri::async_runtime::block_on(preview_page(
            "https://en.wikipedia.org/wiki/Catan".into(),
        ))
        .expect("page");
        assert!(page.html.contains("og:title"));
        assert!(tauri::async_runtime::block_on(preview_page("https://localhost/".into())).is_err());
    }

    #[test]
    fn only_https_links_without_private_addresses() {
        assert!(check_url("https://example.com/a?b=1").is_ok());
        for bad in [
            "http://example.com/",
            "https://example.com:8443/",
            "https://u:p@example.com/",
            "https://127.0.0.1/",
            "https://[::1]/",
            "https://10.1.2.3/x",
            "file:///c:/x",
        ] {
            assert!(check_url(bad).is_err(), "{bad}");
        }
    }
}
