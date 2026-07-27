mod support;

use chacha20poly1305::{
    ChaCha20Poly1305, Nonce,
    aead::{Aead, KeyInit, Payload},
};
use mkrate_mobile_native_core::derive_five_word_sas;
use serde_json::Value;
use snow::{Builder, HandshakeState, params::NoiseParams};
use support::{base64url, class, hex_array, hex_bytes, string, vectors};
use zeroize::Zeroizing;

fn run_message(
    writer: &mut HandshakeState,
    reader: &mut HandshakeState,
    payload: &[u8],
    expected_message_hex: &Value,
) {
    let mut message = vec![0_u8; 65_535];
    let message_len = writer
        .write_message(payload, &mut message)
        .expect("write Noise message");
    message.truncate(message_len);
    assert_eq!(message, hex_bytes(expected_message_hex));

    let mut recovered = vec![0_u8; 65_535];
    let recovered_len = reader
        .read_message(&message, &mut recovered)
        .expect("read Noise message");
    recovered.truncate(recovered_len);
    assert_eq!(recovered, payload);
}

#[test]
fn noise_xx_matches_messages_hash_remote_statics_and_sas() {
    let vectors = vectors();
    let fixture = class(&vectors, "05-noise-xx-pairing");
    let secrets = &fixture["testOnlyPrivateMaterial"];
    let params: NoiseParams = string(&fixture["suite"]).parse().expect("Noise XX suite");
    let prologue = base64url(&fixture["prologueBase64Url"]);
    let mobile_static: [u8; 32] = hex_array(&secrets["mobileX25519"]);
    let desktop_static: [u8; 32] = hex_array(&secrets["desktopX25519"]);
    let mobile_ephemeral: [u8; 32] = hex_array(&secrets["xxMobileEphemeral"]);
    let desktop_ephemeral: [u8; 32] = hex_array(&secrets["xxDesktopEphemeral"]);

    let mut initiator = Builder::new(params.clone())
        .local_private_key(&mobile_static)
        .expect("mobile static")
        .fixed_ephemeral_key_for_testing_only(&mobile_ephemeral)
        .prologue(&prologue)
        .expect("XX prologue")
        .build_initiator()
        .expect("XX initiator");
    let mut responder = Builder::new(params)
        .local_private_key(&desktop_static)
        .expect("desktop static")
        .fixed_ephemeral_key_for_testing_only(&desktop_ephemeral)
        .prologue(&prologue)
        .expect("XX prologue")
        .build_responder()
        .expect("XX responder");

    let payloads = fixture["payloadsUtf8"].as_array().expect("XX payloads");
    let messages = fixture["messagesHex"].as_array().expect("XX messages");
    run_message(
        &mut initiator,
        &mut responder,
        string(&payloads[0]).as_bytes(),
        &messages[0],
    );
    run_message(
        &mut responder,
        &mut initiator,
        string(&payloads[1]).as_bytes(),
        &messages[1],
    );
    run_message(
        &mut initiator,
        &mut responder,
        string(&payloads[2]).as_bytes(),
        &messages[2],
    );

    assert!(initiator.is_handshake_finished() && responder.is_handshake_finished());
    assert_eq!(
        initiator.get_handshake_hash(),
        hex_bytes(&fixture["handshakeHashHex"])
    );
    assert_eq!(
        responder.get_handshake_hash(),
        initiator.get_handshake_hash()
    );
    assert_eq!(
        initiator
            .get_remote_static()
            .expect("desktop remote static"),
        base64url(&fixture["expectedRemoteStatics"]["initiator"]),
    );
    assert_eq!(
        responder.get_remote_static().expect("mobile remote static"),
        base64url(&fixture["expectedRemoteStatics"]["responder"]),
    );
    let expected_sas: Vec<&str> = fixture["sasWords"]
        .as_array()
        .unwrap()
        .iter()
        .map(string)
        .collect();
    assert_eq!(
        derive_five_word_sas(initiator.get_handshake_hash())
            .unwrap()
            .to_vec(),
        expected_sas
    );
}

#[test]
fn noise_ik_matches_messages_hash_and_remote_statics() {
    let vectors = vectors();
    let fixture = class(&vectors, "06-noise-ik-stream");
    let secrets = &fixture["testOnlyPrivateMaterial"];
    let params: NoiseParams = string(&fixture["suite"]).parse().expect("Noise IK suite");
    let prologue = base64url(&fixture["prologueBase64Url"]);
    let mobile_static: [u8; 32] = hex_array(&secrets["mobileX25519"]);
    let desktop_static: [u8; 32] = hex_array(&secrets["desktopX25519"]);
    let mobile_ephemeral: [u8; 32] = hex_array(&secrets["ikMobileEphemeral"]);
    let desktop_ephemeral: [u8; 32] = hex_array(&secrets["ikDesktopEphemeral"]);
    let desktop_public = base64url(&fixture["expectedRemoteStatics"]["initiator"]);

    let mut initiator = Builder::new(params.clone())
        .local_private_key(&mobile_static)
        .expect("mobile static")
        .remote_public_key(&desktop_public)
        .expect("desktop public")
        .fixed_ephemeral_key_for_testing_only(&mobile_ephemeral)
        .prologue(&prologue)
        .expect("IK prologue")
        .build_initiator()
        .expect("IK initiator");
    let mut responder = Builder::new(params)
        .local_private_key(&desktop_static)
        .expect("desktop static")
        .fixed_ephemeral_key_for_testing_only(&desktop_ephemeral)
        .prologue(&prologue)
        .expect("IK prologue")
        .build_responder()
        .expect("IK responder");

    let payloads = fixture["payloadsUtf8"].as_array().expect("IK payloads");
    let messages = fixture["messagesHex"].as_array().expect("IK messages");
    run_message(
        &mut initiator,
        &mut responder,
        string(&payloads[0]).as_bytes(),
        &messages[0],
    );
    run_message(
        &mut responder,
        &mut initiator,
        string(&payloads[1]).as_bytes(),
        &messages[1],
    );

    assert!(initiator.is_handshake_finished() && responder.is_handshake_finished());
    assert_eq!(
        initiator.get_handshake_hash(),
        hex_bytes(&fixture["handshakeHashHex"])
    );
    assert_eq!(
        responder.get_handshake_hash(),
        initiator.get_handshake_hash()
    );
    assert_eq!(
        initiator
            .get_remote_static()
            .expect("desktop remote static"),
        base64url(&fixture["expectedRemoteStatics"]["initiator"]),
    );
    assert_eq!(
        responder.get_remote_static().expect("mobile remote static"),
        base64url(&fixture["expectedRemoteStatics"]["responder"]),
    );

    let aad = base64url(&fixture["routeAadBase64Url"]);
    let plaintext = string(&fixture["plaintextUtf8"]).as_bytes();
    let sequence = fixture["route"]["sequence"]
        .as_u64()
        .expect("route sequence");
    let mut nonce_bytes = [0_u8; 12];
    nonce_bytes[4..].copy_from_slice(&sequence.to_le_bytes());

    // Raw split is test-only and immediately wrapped for zeroization. The
    // production library exposes no raw-key or Noise-state API.
    let (send_key, receive_key) = initiator.dangerously_get_raw_split();
    let send_key = Zeroizing::new(send_key);
    let _receive_key = Zeroizing::new(receive_key);
    let cipher = ChaCha20Poly1305::new_from_slice(send_key.as_ref()).unwrap();
    let ciphertext = cipher
        .encrypt(
            Nonce::from_slice(&nonce_bytes),
            Payload {
                msg: plaintext,
                aad: &aad,
            },
        )
        .expect("route encryption");
    assert_eq!(ciphertext, hex_bytes(&fixture["ciphertextHex"]));
    assert_eq!(
        cipher
            .decrypt(
                Nonce::from_slice(&nonce_bytes),
                Payload {
                    msg: &ciphertext,
                    aad: &aad,
                },
            )
            .expect("route decryption"),
        plaintext,
    );

    let mut tampered_ciphertext = ciphertext.clone();
    tampered_ciphertext[0] ^= 1;
    assert!(
        cipher
            .decrypt(
                Nonce::from_slice(&nonce_bytes),
                Payload {
                    msg: &tampered_ciphertext,
                    aad: &aad,
                },
            )
            .is_err()
    );
    let mut wrong_aad = aad.clone();
    wrong_aad[0] ^= 1;
    assert!(
        cipher
            .decrypt(
                Nonce::from_slice(&nonce_bytes),
                Payload {
                    msg: &ciphertext,
                    aad: &wrong_aad,
                },
            )
            .is_err()
    );
    nonce_bytes[4..].copy_from_slice(&(sequence + 1).to_le_bytes());
    assert!(
        cipher
            .decrypt(
                Nonce::from_slice(&nonce_bytes),
                Payload {
                    msg: &ciphertext,
                    aad: &aad,
                },
            )
            .is_err()
    );
}
