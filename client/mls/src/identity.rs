// SPDX-License-Identifier: AGPL-3.0-only
//
// Call identity keys (ADR 0050).
//
// Each account has one Ed25519 identity key for calls. Its secret is never
// sealed to the server's escrow: it lives on the user's devices and in the
// password vault, and moves to a new device only through pairing with one of
// the user's devices. A device signs its per-call MLS signature key with it,
// so a participant the server made up cannot pass as the user.
//
// Pairing: the new device commits to its ephemeral X25519 key, an existing
// device answers with its own, the new device reveals its key and both show
// seven emoji derived from the shared secret. Only when the user says they
// match does the existing device send the identity secret, encrypted with
// that shared secret. The commitment comes first, so a party in the middle
// cannot search for keys that give the same emoji.

use aes_gcm::aead::{Aead, KeyInit, Payload};
use aes_gcm::{Aes256Gcm, Nonce};
use ed25519_dalek::{Signature, Signer, SigningKey, Verifier, VerifyingKey};
use hkdf::Hkdf;
use sha2::{Digest, Sha256};
use wasm_bindgen::prelude::*;
use x25519_dalek::{PublicKey, StaticSecret};
use zeroize::Zeroize;

use crate::Error;

/// What a call key's signature is bound to.
const CALL_KEY_CONTEXT: &[u8] = b"nosilence call key v1|";
const PAIRING_COMMIT: &[u8] = b"nosilence pairing commit v1|";
const PAIRING_SAS: &[u8] = b"nosilence pairing sas v1";
const PAIRING_TRANSFER: &[u8] = b"nosilence pairing transfer v1";
const NONCE_BYTES: usize = 12;
/// Seven emoji of 6 bits each.
const SAS_EMOJI: usize = 7;

fn random<const N: usize>() -> Result<[u8; N], Error> {
    let mut bytes = [0u8; N];
    getrandom::fill(&mut bytes).map_err(crate::err)?;
    Ok(bytes)
}

fn array32(bytes: &[u8], what: &str) -> Result<[u8; 32], Error> {
    bytes
        .try_into()
        .map_err(|_| Error::new(&format!("{what} must be 32 bytes")))
}

fn signing_key(secret: &[u8]) -> Result<SigningKey, Error> {
    let mut seed = array32(secret, "identity secret")?;
    let key = SigningKey::from_bytes(&seed);
    seed.zeroize();
    Ok(key)
}

/// A new identity secret (an Ed25519 seed, 32 bytes).
#[wasm_bindgen(js_name = newIdentitySecret)]
pub fn new_identity_secret() -> Result<Vec<u8>, Error> {
    Ok(random::<32>()?.to_vec())
}

/// The public identity key (32 bytes) of an identity secret.
#[wasm_bindgen(js_name = identityPublic)]
pub fn identity_public(secret: &[u8]) -> Result<Vec<u8>, Error> {
    Ok(signing_key(secret)?.verifying_key().to_bytes().to_vec())
}

/// Signs `message` with the identity key (records of whom the user verified).
#[wasm_bindgen(js_name = identitySign)]
pub fn identity_sign(secret: &[u8], message: &[u8]) -> Result<Vec<u8>, Error> {
    Ok(signing_key(secret)?.sign(message).to_bytes().to_vec())
}

/// Whether `signature` is the identity key's over `message`.
#[wasm_bindgen(js_name = identityVerify)]
pub fn identity_verify(public: &[u8], message: &[u8], signature: &[u8]) -> bool {
    let (Ok(public), Ok(signature)) = (
        <[u8; 32]>::try_from(public),
        <[u8; 64]>::try_from(signature),
    ) else {
        return false;
    };
    VerifyingKey::from_bytes(&public)
        .and_then(|key| key.verify(message, &Signature::from_bytes(&signature)))
        .is_ok()
}

fn call_key_message(call_key: &[u8]) -> Vec<u8> {
    let mut message = CALL_KEY_CONTEXT.to_vec();
    message.extend_from_slice(call_key);
    message
}

/// The proof that goes with a call: the identity's public key (32 bytes) and
/// its signature over the call's MLS signature key (64 bytes).
pub(crate) fn call_proof(secret: &[u8], call_key: &[u8]) -> Result<Vec<u8>, Error> {
    let key = signing_key(secret)?;
    let mut proof = key.verifying_key().to_bytes().to_vec();
    proof.extend_from_slice(&key.sign(&call_key_message(call_key)).to_bytes());
    Ok(proof)
}

/// The identity key a call proof stands for, if it signs `call_key`.
pub(crate) fn check_call_proof(proof: &[u8], call_key: &[u8]) -> Option<[u8; 32]> {
    if proof.len() != 96 {
        return None;
    }
    let public: [u8; 32] = proof[..32].try_into().ok()?;
    let signature: [u8; 64] = proof[32..].try_into().ok()?;
    VerifyingKey::from_bytes(&public)
        .ok()?
        .verify(
            &call_key_message(call_key),
            &Signature::from_bytes(&signature),
        )
        .ok()
        .map(|_| public)
}

fn transfer_key(
    shared: &[u8; 32],
    new_public: &[u8],
    old_public: &[u8],
) -> Result<[u8; 32], Error> {
    let mut salt = new_public.to_vec();
    salt.extend_from_slice(old_public);
    let mut key = [0u8; 32];
    Hkdf::<Sha256>::new(Some(&salt), shared)
        .expand(PAIRING_TRANSFER, &mut key)
        .map_err(crate::err)?;
    Ok(key)
}

/// One side of pairing a new device with one of the user's devices.
#[wasm_bindgen]
pub struct Pairing {
    secret: StaticSecret,
    public: [u8; 32],
    /// The other side's key once known, and the secret shared with it.
    other: Option<([u8; 32], [u8; 32])>,
    /// Whether this is the new device (it committed first).
    new_device: bool,
}

#[wasm_bindgen]
impl Pairing {
    /// `new_device`: true on the device that asks to be confirmed.
    #[wasm_bindgen(constructor)]
    pub fn new(new_device: bool) -> Result<Pairing, Error> {
        let secret = StaticSecret::from(random::<32>()?);
        let public = PublicKey::from(&secret).to_bytes();
        Ok(Pairing {
            secret,
            public,
            other: None,
            new_device,
        })
    }

    /// This side's ephemeral public key (the new device sends it only after
    /// the other side answered).
    #[wasm_bindgen(getter)]
    pub fn public(&self) -> Vec<u8> {
        self.public.to_vec()
    }

    /// The new device's commitment to its key, sent first.
    #[wasm_bindgen(getter)]
    pub fn commitment(&self) -> Vec<u8> {
        commitment(&self.public).to_vec()
    }

    /// The other side's key. On the existing device, `commitment` is what the
    /// new device sent first, and the key must match it.
    #[wasm_bindgen(js_name = setOther)]
    pub fn set_other(
        &mut self,
        other: &[u8],
        commitment_sent: Option<Vec<u8>>,
    ) -> Result<(), Error> {
        let other = array32(other, "pairing key")?;
        // The new device's key is known from here on: an answer picked after
        // that could be searched for until the emoji match (ADR 0208).
        if self.new_device && self.other.is_some() {
            return Err(Error::new("there is an answer already"));
        }
        if !self.new_device {
            let sent = commitment_sent.ok_or_else(|| Error::new("no commitment"))?;
            if sent != commitment(&other) {
                return Err(Error::new("the key does not match its commitment"));
            }
        }
        let shared = self.secret.diffie_hellman(&PublicKey::from(other));
        if !shared.was_contributory() {
            return Err(Error::new("weak pairing key"));
        }
        self.other = Some((other, shared.to_bytes()));
        Ok(())
    }

    /// Seven numbers from 0 to 63: the emoji both screens show.
    pub fn emoji(&self) -> Result<Vec<u8>, Error> {
        self.emoji_with(&[])
    }

    /// Like `emoji`, with what both sides believe bound in: verifying a
    /// person passes both identity keys, so emoji differ if the server gave
    /// either side a false key (ADR 0050).
    #[wasm_bindgen(js_name = emojiWith)]
    pub fn emoji_with(&self, context: &[u8]) -> Result<Vec<u8>, Error> {
        let (new_public, old_public) = self.order()?;
        let (_, shared) = self.other.as_ref().expect("checked by order");
        let mut salt = new_public.to_vec();
        salt.extend_from_slice(&old_public);
        salt.extend_from_slice(context);
        let mut bits = [0u8; 6];
        Hkdf::<Sha256>::new(Some(&salt), shared)
            .expand(PAIRING_SAS, &mut bits)
            .map_err(crate::err)?;
        let number = bits.iter().fold(0u64, |n, b| (n << 8) | u64::from(*b));
        Ok((0..SAS_EMOJI)
            .map(|i| ((number >> (42 - 6 * (i + 1))) & 63) as u8)
            .collect())
    }

    /// On the existing device, after the user said the emoji match: the
    /// identity secret for the new device.
    #[wasm_bindgen(js_name = sealIdentity)]
    pub fn seal_identity(&self, identity_secret: &[u8]) -> Result<Vec<u8>, Error> {
        if self.new_device {
            return Err(Error::new("only the existing device sends the identity"));
        }
        array32(identity_secret, "identity secret")?;
        let cipher = self.cipher()?;
        let nonce = random::<NONCE_BYTES>()?;
        let sealed = cipher
            .encrypt(
                Nonce::from_slice(&nonce),
                Payload {
                    msg: identity_secret,
                    aad: PAIRING_TRANSFER,
                },
            )
            .map_err(crate::err)?;
        let mut out = nonce.to_vec();
        out.extend_from_slice(&sealed);
        Ok(out)
    }

    /// On the new device: the identity secret the existing device sent.
    #[wasm_bindgen(js_name = openIdentity)]
    pub fn open_identity(&self, sealed: &[u8]) -> Result<Vec<u8>, Error> {
        if sealed.len() < NONCE_BYTES {
            return Err(Error::new("not a sealed identity"));
        }
        let (nonce, body) = sealed.split_at(NONCE_BYTES);
        let secret = self
            .cipher()?
            .decrypt(
                Nonce::from_slice(nonce),
                Payload {
                    msg: body,
                    aad: PAIRING_TRANSFER,
                },
            )
            .map_err(|_| Error::new("the identity was not sealed for this pairing"))?;
        array32(&secret, "identity secret")?;
        Ok(secret)
    }
}

impl Pairing {
    /// (new device's key, existing device's key)
    fn order(&self) -> Result<([u8; 32], [u8; 32]), Error> {
        let (other, _) = self
            .other
            .as_ref()
            .ok_or_else(|| Error::new("no other side yet"))?;
        Ok(if self.new_device {
            (self.public, *other)
        } else {
            (*other, self.public)
        })
    }

    fn cipher(&self) -> Result<Aes256Gcm, Error> {
        let (new_public, old_public) = self.order()?;
        let (_, shared) = self.other.as_ref().expect("checked by order");
        let mut key = transfer_key(shared, &new_public, &old_public)?;
        let cipher = Aes256Gcm::new_from_slice(&key).map_err(crate::err);
        key.zeroize();
        cipher
    }
}

fn commitment(public: &[u8; 32]) -> [u8; 32] {
    let mut hash = Sha256::new();
    hash.update(PAIRING_COMMIT);
    hash.update(public);
    hash.finalize().into()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn identity_signatures() {
        let secret = new_identity_secret().unwrap();
        let public = identity_public(&secret).unwrap();
        let signature = identity_sign(&secret, b"record").unwrap();
        assert!(identity_verify(&public, b"record", &signature));
        assert!(!identity_verify(&public, b"other", &signature));
        assert!(!identity_verify(&public[..31], b"record", &signature));
    }

    #[test]
    fn a_call_proof_holds_only_for_its_key() {
        let secret = new_identity_secret().unwrap();
        let proof = call_proof(&secret, b"call key").unwrap();
        let public = identity_public(&secret).unwrap();
        assert_eq!(
            check_call_proof(&proof, b"call key").unwrap().to_vec(),
            public
        );
        assert!(check_call_proof(&proof, b"another key").is_none());
        let mut changed = proof.clone();
        changed[40] ^= 1;
        assert!(check_call_proof(&changed, b"call key").is_none());
        // Someone else's key in front of a real signature.
        let mut swapped = identity_public(&new_identity_secret().unwrap()).unwrap();
        swapped.extend_from_slice(&proof[32..]);
        assert!(check_call_proof(&swapped, b"call key").is_none());
        assert!(check_call_proof(&proof[..95], b"call key").is_none());
    }

    #[test]
    fn pairing_moves_the_identity_when_both_show_the_same_emoji() {
        let mut new = Pairing::new(true).unwrap();
        let mut old = Pairing::new(false).unwrap();
        let commitment = new.commitment();
        new.set_other(&old.public(), None).unwrap();
        old.set_other(&new.public(), Some(commitment)).unwrap();

        let emoji = new.emoji().unwrap();
        assert_eq!(emoji.len(), 7);
        assert!(emoji.iter().all(|e| *e < 64));
        assert_eq!(old.emoji().unwrap(), emoji);

        let identity = new_identity_secret().unwrap();
        let sealed = old.seal_identity(&identity).unwrap();
        assert_eq!(new.open_identity(&sealed).unwrap(), identity);
        assert!(
            new.seal_identity(&identity).is_err(),
            "the new device has none to send"
        );
    }

    #[test]
    fn someone_in_the_middle_is_caught() {
        let new = Pairing::new(true).unwrap();
        let mut old = Pairing::new(false).unwrap();
        let commitment = new.commitment();
        // The server swaps the new device's key for its own after the commitment.
        let middle = Pairing::new(true).unwrap();
        assert!(old.set_other(&middle.public(), Some(commitment)).is_err());

        // Without the commitment check the emoji would differ anyway.
        let mut new = Pairing::new(true).unwrap();
        let mut middle_to_new = Pairing::new(false).unwrap();
        new.set_other(&middle_to_new.public(), None).unwrap();
        middle_to_new
            .set_other(&new.public(), Some(new.commitment()))
            .unwrap();
        let mut old = Pairing::new(false).unwrap();
        let mut middle_to_old = Pairing::new(true).unwrap();
        middle_to_old.set_other(&old.public(), None).unwrap();
        old.set_other(&middle_to_old.public(), Some(middle_to_old.commitment()))
            .unwrap();
        assert_ne!(new.emoji().unwrap(), old.emoji().unwrap());

        // A sealed identity opens only in its own pairing.
        let sealed = old.seal_identity(&new_identity_secret().unwrap()).unwrap();
        assert!(new.open_identity(&sealed).is_err());
    }

    #[test]
    fn verifying_people_binds_the_identity_keys_both_sides_hold() {
        let mut asker = Pairing::new(true).unwrap();
        let mut answerer = Pairing::new(false).unwrap();
        let commitment = asker.commitment();
        asker.set_other(&answerer.public(), None).unwrap();
        answerer
            .set_other(&asker.public(), Some(commitment))
            .unwrap();
        let keys = [[1u8; 32], [2u8; 32]].concat();
        assert_eq!(
            asker.emoji_with(&keys).unwrap(),
            answerer.emoji_with(&keys).unwrap()
        );
        // The server gave one side a false key for the other.
        let false_keys = [[1u8; 32], [3u8; 32]].concat();
        assert_ne!(
            asker.emoji_with(&keys).unwrap(),
            answerer.emoji_with(&false_keys).unwrap()
        );
        assert_eq!(asker.emoji().unwrap(), asker.emoji_with(&[]).unwrap());
    }
}
