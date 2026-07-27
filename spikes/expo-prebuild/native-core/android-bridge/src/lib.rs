use mkrate_mobile_native_core::{
    CryptoError, derive_five_word_sas, ed25519_public_key, sign_ed25519,
    verify_ed25519_strict, x25519_public_key, x25519_shared_secret_strict,
};
use std::ffi::c_void;

mod canonical {
    include!(concat!(env!("OUT_DIR"), "/canonical_probe.rs"));
}

const ED25519_VALID: u32 = 1 << 0;
const ED25519_SIGNED: u32 = 1 << 1;
const ED25519_TAMPER_REJECTED: u32 = 1 << 2;
const ZIP215_REJECTED: u32 = 1 << 3;
const X25519_PUBLIC_MATCHED: u32 = 1 << 4;
const X25519_LOW_ORDER_REJECTED: u32 = 1 << 5;
const SAS_MATCHED: u32 = 1 << 6;
pub const EXPECTED_PRIMITIVE_PROBE_MASK: u32 = ED25519_VALID
    | ED25519_SIGNED
    | ED25519_TAMPER_REJECTED
    | ZIP215_REJECTED
    | X25519_PUBLIC_MATCHED
    | X25519_LOW_ORDER_REJECTED
    | SAS_MATCHED;

#[must_use]
pub fn run_primitive_probe() -> u32 {
    let mut result = 0;
    if verify_ed25519_strict(
        &canonical::MOBILE_SIGNATURE,
        canonical::MOBILE_SIGNED_PAYLOAD,
        &canonical::MOBILE_ED_PUBLIC,
    ) {
        result |= ED25519_VALID;
    }

    if ed25519_public_key(canonical::MOBILE_ED_PRIVATE) == canonical::MOBILE_ED_PUBLIC
        && sign_ed25519(
            canonical::MOBILE_ED_PRIVATE,
            canonical::MOBILE_SIGNED_PAYLOAD,
        ) == canonical::MOBILE_SIGNATURE
    {
        result |= ED25519_SIGNED;
    }

    let mut tampered = canonical::MOBILE_SIGNED_PAYLOAD.to_vec();
    if let Some(last) = tampered.last_mut() {
        *last ^= 1;
    }
    if !verify_ed25519_strict(
        &canonical::MOBILE_SIGNATURE,
        &tampered,
        &canonical::MOBILE_ED_PUBLIC,
    ) {
        result |= ED25519_TAMPER_REJECTED;
    }
    if !verify_ed25519_strict(
        &canonical::ZIP215_SIGNATURE,
        canonical::ZIP215_MESSAGE,
        &canonical::ZIP215_PUBLIC,
    ) {
        result |= ZIP215_REJECTED;
    }
    if x25519_public_key(canonical::MOBILE_X_PRIVATE) == canonical::MOBILE_X_PUBLIC {
        result |= X25519_PUBLIC_MATCHED;
    }
    if x25519_shared_secret_strict(canonical::MOBILE_X_PRIVATE, [0_u8; 32])
        == Err(CryptoError::AllZeroSharedSecret)
    {
        result |= X25519_LOW_ORDER_REJECTED;
    }
    if derive_five_word_sas(canonical::XX_HANDSHAKE_HASH)
        .is_ok_and(|words| words == canonical::EXPECTED_SAS)
    {
        result |= SAS_MATCHED;
    }
    result
}

/// The ignored raw JNI pointers are never dereferenced. The exported function
/// returns only `1` for complete success or `0` for failure; it accepts and
/// returns no key material, messages, signatures, or Noise state.
#[unsafe(no_mangle)]
pub extern "system" fn Java_expo_modules_mkratenativesecurity_MkrateNativeSecurityBridge_runPrimitiveProbe(
    _env: *mut c_void,
    _class: *mut c_void,
) -> i32 {
    i32::from(run_primitive_probe() == EXPECTED_PRIMITIVE_PROBE_MASK)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn canonical_primitive_probe_passes_every_bit() {
        assert_eq!(run_primitive_probe(), EXPECTED_PRIMITIVE_PROBE_MASK);
    }
}
