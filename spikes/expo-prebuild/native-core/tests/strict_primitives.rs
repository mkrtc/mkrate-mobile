mod support;

use ed25519_dalek::{Signer, SigningKey};
use mkrate_mobile_native_core::{CryptoError, verify_ed25519_strict, x25519_shared_secret_strict};
use support::{base64url, class, hex_array, string, vectors};
use x25519_dalek::{X25519_BASEPOINT_BYTES, x25519};

#[test]
fn strict_ed25519_matches_signed_payloads_and_rejects_zip215() {
    let vectors = vectors();
    let fixture = class(&vectors, "04-strict-ed25519");
    let data = &fixture["fixture"];
    let secrets = &data["testOnlyPrivateMaterial"];
    let identities = &data["identities"];

    for role in ["mobile", "desktop"] {
        let secret: [u8; 32] = hex_array(&secrets[format!("{role}Ed25519")]);
        let signing_key = SigningKey::from_bytes(&secret);
        let public: [u8; 32] = base64url(&identities[format!("{role}RelayAuthPublicKey")])
            .try_into()
            .expect("32-byte public key");
        assert_eq!(signing_key.verifying_key().to_bytes(), public);

        let payload = base64url(&data[format!("{role}SignedPayloadBase64Url")]);
        let expected_signature: [u8; 64] = hex_array(&data[format!("{role}SignatureHex")]);
        assert_eq!(signing_key.sign(&payload).to_bytes(), expected_signature);
        assert!(verify_ed25519_strict(
            &expected_signature,
            &payload,
            &public
        ));

        let mut tampered = payload.clone();
        *tampered.last_mut().expect("non-empty signed payload") ^= 1;
        assert!(!verify_ed25519_strict(
            &expected_signature,
            &tampered,
            &public
        ));
    }

    let zip215 = &fixture["zip215RejectionFixture"];
    let public: [u8; 32] = hex_array(&zip215["publicKeyHex"]);
    let signature: [u8; 64] = hex_array(&zip215["signatureHex"]);
    let message = base64url(&zip215["messageBase64Url"]);
    assert_eq!(string(&zip215["requiredStrictOutcome"]), "reject");
    assert!(!verify_ed25519_strict(&signature, &message, &public));
}

#[test]
fn x25519_matches_fixture_public_keys_and_rejects_low_order_input() {
    let vectors = vectors();
    let fixture = class(&vectors, "05-noise-xx-pairing");
    let secrets = &fixture["testOnlyPrivateMaterial"];
    let expected = &fixture["expectedRemoteStatics"];

    let mobile_private: [u8; 32] = hex_array(&secrets["mobileX25519"]);
    let desktop_private: [u8; 32] = hex_array(&secrets["desktopX25519"]);
    assert_eq!(
        x25519(mobile_private, X25519_BASEPOINT_BYTES).to_vec(),
        base64url(&expected["responder"]),
    );
    assert_eq!(
        x25519(desktop_private, X25519_BASEPOINT_BYTES).to_vec(),
        base64url(&expected["initiator"]),
    );
    assert_eq!(
        x25519_shared_secret_strict(mobile_private, [0_u8; 32]),
        Err(CryptoError::AllZeroSharedSecret),
    );
}
