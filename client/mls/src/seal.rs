// SPDX-License-Identifier: AGPL-3.0-only
//
// Sealing a community key to a member's account key, and signing (ADR 0030).
//
// A sealed box: a fresh X25519 key pair for each box, its shared secret with
// the recipient's account key stretched with HKDF-SHA256 into an AES-256-GCM
// key. Only the recipient's account secret opens it. `context` (the
// community, version and recipient) is bound in as associated data, so a box
// cannot be moved to another place. Signatures are Ed25519 with the
// account's signing key.

use aes_gcm::aead::{Aead, KeyInit, Payload};
use aes_gcm::{Aes256Gcm, Nonce};
use ed25519_dalek::{Signature, Signer, SigningKey, Verifier, VerifyingKey};
use hkdf::Hkdf;
use sha2::Sha256;
use wasm_bindgen::prelude::*;
use x25519_dalek::{PublicKey, StaticSecret};
use zeroize::Zeroize;

use crate::Error;

const INFO: &[u8] = b"nosilence sealed box v1";
const NONCE_BYTES: usize = 12;

fn array32(bytes: &[u8], what: &str) -> Result<[u8; 32], Error> {
    bytes
        .try_into()
        .map_err(|_| Error::new(&format!("{what} must be 32 bytes")))
}

fn random<const N: usize>() -> Result<[u8; N], Error> {
    let mut bytes = [0u8; N];
    getrandom::fill(&mut bytes).map_err(crate::err)?;
    Ok(bytes)
}

fn box_key(
    shared: &[u8; 32],
    ephemeral: &[u8; 32],
    recipient: &[u8; 32],
) -> Result<Aes256Gcm, Error> {
    let mut salt = [0u8; 64];
    salt[..32].copy_from_slice(ephemeral);
    salt[32..].copy_from_slice(recipient);
    let mut key = [0u8; 32];
    Hkdf::<Sha256>::new(Some(&salt), shared)
        .expand(INFO, &mut key)
        .map_err(crate::err)?;
    let cipher = Aes256Gcm::new_from_slice(&key).map_err(crate::err);
    key.zeroize();
    cipher
}

/// Seals `plain` to an account's public key (its first 32 bytes, X25519):
/// ephemeral public key (32), nonce (12), ciphertext.
#[wasm_bindgen(js_name = sealTo)]
pub fn seal_to(account_public: &[u8], plain: &[u8], context: &[u8]) -> Result<Vec<u8>, Error> {
    if account_public.len() != 64 {
        return Err(Error::new("account public key must be 64 bytes"));
    }
    let recipient = array32(&account_public[..32], "X25519 key")?;
    let ephemeral = StaticSecret::from(random::<32>()?);
    let ephemeral_public = PublicKey::from(&ephemeral).to_bytes();
    let shared = ephemeral.diffie_hellman(&PublicKey::from(recipient));
    let cipher = box_key(shared.as_bytes(), &ephemeral_public, &recipient)?;
    let nonce = random::<NONCE_BYTES>()?;
    let sealed = cipher
        .encrypt(
            Nonce::from_slice(&nonce),
            Payload {
                msg: plain,
                aad: context,
            },
        )
        .map_err(crate::err)?;
    let mut out = ephemeral_public.to_vec();
    out.extend_from_slice(&nonce);
    out.extend_from_slice(&sealed);
    Ok(out)
}

/// Opens a box sealed to this account (`account_secret`: 64 bytes, X25519 first).
#[wasm_bindgen(js_name = openSealed)]
pub fn open_sealed(account_secret: &[u8], sealed: &[u8], context: &[u8]) -> Result<Vec<u8>, Error> {
    if account_secret.len() != 64 || sealed.len() < 32 + NONCE_BYTES {
        return Err(Error::new("not a sealed box"));
    }
    let mut x = array32(&account_secret[..32], "X25519 secret")?;
    let secret = StaticSecret::from(x);
    x.zeroize();
    let recipient = PublicKey::from(&secret).to_bytes();
    let ephemeral = array32(&sealed[..32], "ephemeral key")?;
    let shared = secret.diffie_hellman(&PublicKey::from(ephemeral));
    let cipher = box_key(shared.as_bytes(), &ephemeral, &recipient)?;
    let (nonce, body) = sealed[32..].split_at(NONCE_BYTES);
    cipher
        .decrypt(
            Nonce::from_slice(nonce),
            Payload {
                msg: body,
                aad: context,
            },
        )
        .map_err(|_| Error::new("this box is not for this account, or was changed"))
}

/// Signs `message` with the account's signing key (the secret's last 32 bytes).
#[wasm_bindgen]
pub fn sign(account_secret: &[u8], message: &[u8]) -> Result<Vec<u8>, Error> {
    if account_secret.len() != 64 {
        return Err(Error::new("account secret must be 64 bytes"));
    }
    let mut seed = array32(&account_secret[32..], "Ed25519 seed")?;
    let key = SigningKey::from_bytes(&seed);
    seed.zeroize();
    Ok(key.sign(message).to_bytes().to_vec())
}

/// Whether `signature` is the account's (public key: its last 32 bytes) over `message`.
#[wasm_bindgen]
pub fn verify(account_public: &[u8], message: &[u8], signature: &[u8]) -> bool {
    let (Ok(key), Ok(sig)) = (
        account_public
            .get(32..64)
            .ok_or(())
            .and_then(|b| <[u8; 32]>::try_from(b).map_err(|_| ())),
        <[u8; 64]>::try_from(signature),
    ) else {
        return false;
    };
    match VerifyingKey::from_bytes(&key) {
        Ok(key) => key.verify(message, &Signature::from_bytes(&sig)).is_ok(),
        Err(_) => false,
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::account::{account_public, new_account_secret};

    #[test]
    fn only_the_recipient_opens_a_box_in_its_context() {
        let alice = new_account_secret().unwrap();
        let bob = new_account_secret().unwrap();
        let sealed = seal_to(
            &account_public(&alice).unwrap(),
            b"community key",
            b"c1|1|alice",
        )
        .unwrap();
        assert_eq!(
            open_sealed(&alice, &sealed, b"c1|1|alice").unwrap(),
            b"community key"
        );
        assert!(
            open_sealed(&bob, &sealed, b"c1|1|alice").is_err(),
            "another account"
        );
        assert!(
            open_sealed(&alice, &sealed, b"c1|2|alice").is_err(),
            "another context"
        );
        let mut changed = sealed.clone();
        *changed.last_mut().unwrap() ^= 1;
        assert!(open_sealed(&alice, &changed, b"c1|1|alice").is_err());
    }

    #[test]
    fn signatures_check_out_only_for_their_key_and_message() {
        let alice = new_account_secret().unwrap();
        let public = account_public(&alice).unwrap();
        let sig = sign(&alice, b"envelope").unwrap();
        assert!(verify(&public, b"envelope", &sig));
        assert!(!verify(&public, b"other", &sig));
        let other = account_public(&new_account_secret().unwrap()).unwrap();
        assert!(!verify(&other, b"envelope", &sig));
        assert!(!verify(&public[..10], b"envelope", &sig));
    }
}
