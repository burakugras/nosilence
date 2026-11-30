// SPDX-License-Identifier: AGPL-3.0-only
//
// Account keys and the key vault (ADR 0029).
//
// Every account has one key pair for encryption (X25519) and one for signing
// (Ed25519), the same on all of its devices. The secret halves travel only
// inside the vault: encrypted on the device with a key derived from the
// user's password, so the server stores the vault but cannot open it.
//
// The password is stretched once with Argon2id into 64 bytes: the first 32
// are the login key the server checks (in place of the password), the last
// 32 the vault key, which never leaves the device.

use aes_gcm::aead::{Aead, KeyInit, Payload};
use aes_gcm::{Aes256Gcm, Nonce};
use argon2::{Algorithm, Argon2, Params, Version};
use wasm_bindgen::prelude::*;
use zeroize::Zeroize;

use crate::Error;

/// Argon2id cost: 64 MiB, 3 passes, 1 lane (above OWASP's minimum). Changing
/// it changes every login key, so it is part of the account format.
const MEMORY_KIB: u32 = 64 * 1024;
const PASSES: u32 = 3;
pub const SALT_BYTES: usize = 16;
const NONCE_BYTES: usize = 12;
/// What a vault's encryption is bound to, so its bytes cannot be reused elsewhere.
const VAULT_AAD: &[u8] = b"nosilence vault v1";

fn random<const N: usize>() -> Result<[u8; N], Error> {
    let mut bytes = [0u8; N];
    getrandom::fill(&mut bytes).map_err(crate::err)?;
    Ok(bytes)
}

/// 64 bytes from a password and the account's salt: login key, then vault key.
#[wasm_bindgen(js_name = derivePasswordKeys)]
pub fn derive_password_keys(password: &str, salt: &[u8]) -> Result<Vec<u8>, Error> {
    if salt.len() != SALT_BYTES {
        return Err(Error::new("salt must be 16 bytes"));
    }
    let params = Params::new(MEMORY_KIB, PASSES, 1, Some(64)).map_err(crate::err)?;
    let mut out = vec![0u8; 64];
    Argon2::new(Algorithm::Argon2id, Version::V0x13, params)
        .hash_password_into(password.as_bytes(), salt, &mut out)
        .map_err(crate::err)?;
    Ok(out)
}

/// A new random salt for an account or a vault.
#[wasm_bindgen(js_name = newSalt)]
pub fn new_salt() -> Result<Vec<u8>, Error> {
    Ok(random::<SALT_BYTES>()?.to_vec())
}

/// New account secret: X25519 secret (32 bytes), then Ed25519 seed (32 bytes).
#[wasm_bindgen(js_name = newAccountSecret)]
pub fn new_account_secret() -> Result<Vec<u8>, Error> {
    Ok(random::<64>()?.to_vec())
}

/// The public halves of an account secret: X25519 (32 bytes), then Ed25519 (32 bytes).
#[wasm_bindgen(js_name = accountPublic)]
pub fn account_public(secret: &[u8]) -> Result<Vec<u8>, Error> {
    if secret.len() != 64 {
        return Err(Error::new("account secret must be 64 bytes"));
    }
    let mut x = [0u8; 32];
    x.copy_from_slice(&secret[..32]);
    let mut ed = [0u8; 32];
    ed.copy_from_slice(&secret[32..]);
    let x_secret = x25519_dalek::StaticSecret::from(x);
    let ed_key = ed25519_dalek::SigningKey::from_bytes(&ed);
    x.zeroize();
    ed.zeroize();
    let mut public = x25519_dalek::PublicKey::from(&x_secret).as_bytes().to_vec();
    public.extend_from_slice(ed_key.verifying_key().as_bytes());
    Ok(public)
}

/// Encrypts `plain` with a 32-byte vault key: nonce (12 bytes), then ciphertext.
#[wasm_bindgen(js_name = sealVault)]
pub fn seal_vault(key: &[u8], plain: &[u8]) -> Result<Vec<u8>, Error> {
    let cipher = Aes256Gcm::new_from_slice(key).map_err(crate::err)?;
    let nonce = random::<NONCE_BYTES>()?;
    let sealed = cipher
        .encrypt(
            Nonce::from_slice(&nonce),
            Payload {
                msg: plain,
                aad: VAULT_AAD,
            },
        )
        .map_err(crate::err)?;
    let mut out = nonce.to_vec();
    out.extend_from_slice(&sealed);
    Ok(out)
}

/// Opens a vault sealed with `seal_vault`; fails with a wrong key or changed bytes.
#[wasm_bindgen(js_name = openVault)]
pub fn open_vault(key: &[u8], sealed: &[u8]) -> Result<Vec<u8>, Error> {
    if sealed.len() < NONCE_BYTES {
        return Err(Error::new("vault too short"));
    }
    let cipher = Aes256Gcm::new_from_slice(key).map_err(crate::err)?;
    let (nonce, body) = sealed.split_at(NONCE_BYTES);
    cipher
        .decrypt(
            Nonce::from_slice(nonce),
            Payload {
                msg: body,
                aad: VAULT_AAD,
            },
        )
        .map_err(|_| Error::new("wrong password or damaged vault"))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn same_password_and_salt_give_the_same_keys() {
        let salt = [7u8; 16];
        let a = derive_password_keys("correct horse battery", &salt).unwrap();
        let b = derive_password_keys("correct horse battery", &salt).unwrap();
        assert_eq!(a, b);
        assert_eq!(a.len(), 64);
        assert_ne!(a[..32], a[32..], "login key and vault key differ");
        let other = derive_password_keys("correct horse battery", &[8u8; 16]).unwrap();
        assert_ne!(a, other, "the salt matters");
        assert!(derive_password_keys("x", &[0u8; 8]).is_err());
    }

    #[test]
    fn a_vault_opens_only_with_its_key() {
        let key = [1u8; 32];
        let sealed = seal_vault(&key, b"account secret").unwrap();
        assert_eq!(open_vault(&key, &sealed).unwrap(), b"account secret");
        assert!(open_vault(&[2u8; 32], &sealed).is_err());
        let mut changed = sealed.clone();
        *changed.last_mut().unwrap() ^= 1;
        assert!(open_vault(&key, &changed).is_err());
        assert_ne!(
            seal_vault(&key, b"account secret").unwrap(),
            sealed,
            "fresh nonce"
        );
    }

    #[test]
    fn public_keys_follow_from_the_secret() {
        let secret = new_account_secret().unwrap();
        let public = account_public(&secret).unwrap();
        assert_eq!(public.len(), 64);
        assert_eq!(account_public(&secret).unwrap(), public);
        assert_ne!(
            account_public(&new_account_secret().unwrap()).unwrap(),
            public
        );
        assert!(account_public(&secret[..32]).is_err());
    }
}
