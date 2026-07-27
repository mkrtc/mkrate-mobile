mod support;

use snow::{Builder, params::NoiseParams};
use support::{base64url, class, hex_array, string, vectors};

#[test]
fn noise_xx_rejects_tampered_authenticated_message() {
    let vectors = vectors();
    let fixture = class(&vectors, "05-noise-xx-pairing");
    let secrets = &fixture["testOnlyPrivateMaterial"];
    let params: NoiseParams = string(&fixture["suite"]).parse().unwrap();
    let prologue = base64url(&fixture["prologueBase64Url"]);
    let mobile_static: [u8; 32] = hex_array(&secrets["mobileX25519"]);
    let desktop_static: [u8; 32] = hex_array(&secrets["desktopX25519"]);
    let mobile_ephemeral: [u8; 32] = hex_array(&secrets["xxMobileEphemeral"]);
    let desktop_ephemeral: [u8; 32] = hex_array(&secrets["xxDesktopEphemeral"]);
    let payloads = fixture["payloadsUtf8"].as_array().expect("XX payloads");

    let mut initiator = Builder::new(params.clone())
        .local_private_key(&mobile_static)
        .unwrap()
        .fixed_ephemeral_key_for_testing_only(&mobile_ephemeral)
        .prologue(&prologue)
        .unwrap()
        .build_initiator()
        .unwrap();
    let mut responder = Builder::new(params)
        .local_private_key(&desktop_static)
        .unwrap()
        .fixed_ephemeral_key_for_testing_only(&desktop_ephemeral)
        .prologue(&prologue)
        .unwrap()
        .build_responder()
        .unwrap();

    let mut message = vec![0_u8; 65_535];
    let mut payload = vec![0_u8; 65_535];
    let first_len = initiator
        .write_message(string(&payloads[0]).as_bytes(), &mut message)
        .unwrap();
    responder
        .read_message(&message[..first_len], &mut payload)
        .unwrap();
    let second_len = responder
        .write_message(string(&payloads[1]).as_bytes(), &mut message)
        .unwrap();
    message[second_len - 1] ^= 1;
    assert!(
        initiator
            .read_message(&message[..second_len], &mut payload)
            .is_err()
    );
}

#[test]
fn noise_ik_rejects_wrong_prologue_before_accepting_identity() {
    let vectors = vectors();
    let fixture = class(&vectors, "06-noise-ik-stream");
    let secrets = &fixture["testOnlyPrivateMaterial"];
    let params: NoiseParams = string(&fixture["suite"]).parse().unwrap();
    let prologue = base64url(&fixture["prologueBase64Url"]);
    let mut wrong_prologue = prologue.clone();
    wrong_prologue[0] ^= 1;
    let mobile_static: [u8; 32] = hex_array(&secrets["mobileX25519"]);
    let desktop_static: [u8; 32] = hex_array(&secrets["desktopX25519"]);
    let mobile_ephemeral: [u8; 32] = hex_array(&secrets["ikMobileEphemeral"]);
    let desktop_ephemeral: [u8; 32] = hex_array(&secrets["ikDesktopEphemeral"]);
    let desktop_public = base64url(&fixture["expectedRemoteStatics"]["initiator"]);
    let payloads = fixture["payloadsUtf8"].as_array().expect("IK payloads");

    let mut initiator = Builder::new(params.clone())
        .local_private_key(&mobile_static)
        .unwrap()
        .remote_public_key(&desktop_public)
        .unwrap()
        .fixed_ephemeral_key_for_testing_only(&mobile_ephemeral)
        .prologue(&prologue)
        .unwrap()
        .build_initiator()
        .unwrap();
    let mut responder = Builder::new(params)
        .local_private_key(&desktop_static)
        .unwrap()
        .fixed_ephemeral_key_for_testing_only(&desktop_ephemeral)
        .prologue(&wrong_prologue)
        .unwrap()
        .build_responder()
        .unwrap();

    let mut message = vec![0_u8; 65_535];
    let mut payload = vec![0_u8; 65_535];
    let message_len = initiator
        .write_message(string(&payloads[0]).as_bytes(), &mut message)
        .unwrap();
    assert!(
        responder
            .read_message(&message[..message_len], &mut payload)
            .is_err()
    );
}
