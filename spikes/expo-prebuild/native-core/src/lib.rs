use bip39::Language;
use ed25519_dalek::{Signature, VerifyingKey};
use x25519_dalek::x25519;
use zeroize::{Zeroize, Zeroizing};

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum CryptoError {
    InvalidHandshakeHashLength,
    AllZeroSharedSecret,
}

/// Strictly verifies Ed25519 and rejects malformed, weak, and non-canonical
/// inputs according to `ed25519-dalek::VerifyingKey::verify_strict`.
#[must_use]
pub fn verify_ed25519_strict(signature: &[u8; 64], message: &[u8], public_key: &[u8; 32]) -> bool {
    let Ok(key) = VerifyingKey::from_bytes(public_key) else {
        return false;
    };
    let signature = Signature::from_bytes(signature);
    key.verify_strict(message, &signature).is_ok()
}

/// Computes X25519 and fails closed on the RFC 7748 all-zero result produced by
/// low-order public inputs. Private material is zeroized after use.
pub fn x25519_shared_secret_strict(
    mut private_key: [u8; 32],
    public_key: [u8; 32],
) -> Result<Zeroizing<[u8; 32]>, CryptoError> {
    let shared = Zeroizing::new(x25519(private_key, public_key));
    private_key.zeroize();
    if shared.iter().all(|byte| *byte == 0) {
        Err(CryptoError::AllZeroSharedSecret)
    } else {
        Ok(shared)
    }
}

/// Derives the five 11-bit BIP39-English SAS words from the first 55 bits of
/// the 64-byte BLAKE2b Noise handshake hash.
pub fn derive_five_word_sas(handshake_hash: &[u8]) -> Result<[&'static str; 5], CryptoError> {
    if handshake_hash.len() != 64 {
        return Err(CryptoError::InvalidHandshakeHashLength);
    }
    let mut accumulator = 0_u64;
    for byte in &handshake_hash[..7] {
        accumulator = (accumulator << 8) | u64::from(*byte);
    }
    accumulator >>= 1;
    let dictionary = Language::English.word_list();
    Ok(std::array::from_fn(|index| {
        let shift = (4 - index) * 11;
        dictionary[((accumulator >> shift) & 0x7ff) as usize]
    }))
}
