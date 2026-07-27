use base64ct::{Base64UrlUnpadded, Encoding};
use serde_json::Value;
use std::{env, fs, path::PathBuf};

fn text<'a>(value: &'a Value, path: &str) -> &'a str {
    value.as_str().unwrap_or_else(|| panic!("missing fixture string: {path}"))
}

fn b64(value: &Value, path: &str) -> Vec<u8> {
    Base64UrlUnpadded::decode_vec(text(value, path))
        .unwrap_or_else(|_| panic!("invalid fixture base64url: {path}"))
}

fn hex_bytes(value: &Value, path: &str) -> Vec<u8> {
    hex::decode(text(value, path)).unwrap_or_else(|_| panic!("invalid fixture hex: {path}"))
}

fn rust_array(bytes: &[u8]) -> String {
    format!("{:?}", bytes)
}

fn main() {
    println!("cargo:rerun-if-env-changed=MKRATE_PROTOCOL_VECTORS");
    let manifest = PathBuf::from(env!("CARGO_MANIFEST_DIR"));
    let vectors_path = env::var_os("MKRATE_PROTOCOL_VECTORS")
        .map(PathBuf::from)
        .unwrap_or_else(|| manifest.join("../../node_modules/@mkrate/relay-protocol/dist/conformance/vectors.json"));
    println!("cargo:rerun-if-changed={}", vectors_path.display());

    let vectors: Value = serde_json::from_str(
        &fs::read_to_string(&vectors_path).expect("canonical protocol vectors must be readable"),
    )
    .expect("canonical protocol vectors must be valid JSON");
    let strict = &vectors["classes"]["04-strict-ed25519"];
    let fixture = &strict["fixture"];
    let zip215 = &strict["zip215RejectionFixture"];
    let xx = &vectors["classes"]["05-noise-xx-pairing"];
    let sas_words = xx["sasWords"].as_array().expect("five SAS words");
    assert_eq!(sas_words.len(), 5, "canonical SAS must contain five words");

    let generated = format!(
        "pub const MOBILE_ED_PRIVATE: [u8; 32] = {mobile_private:?};\n\
         pub const MOBILE_ED_PUBLIC: [u8; 32] = {mobile_public:?};\n\
         pub const MOBILE_SIGNED_PAYLOAD: &[u8] = &{mobile_payload};\n\
         pub const MOBILE_SIGNATURE: [u8; 64] = {mobile_signature:?};\n\
         pub const ZIP215_PUBLIC: [u8; 32] = {zip_public:?};\n\
         pub const ZIP215_MESSAGE: &[u8] = &{zip_message};\n\
         pub const ZIP215_SIGNATURE: [u8; 64] = {zip_signature:?};\n\
         pub const MOBILE_X_PRIVATE: [u8; 32] = {mobile_x_private:?};\n\
         pub const MOBILE_X_PUBLIC: [u8; 32] = {mobile_x_public:?};\n\
         pub const XX_HANDSHAKE_HASH: &[u8] = &{handshake_hash};\n\
         pub const EXPECTED_SAS: [&str; 5] = [{sas}];\n",
        mobile_private = hex_bytes(&fixture["testOnlyPrivateMaterial"]["mobileEd25519"], "mobile test Ed25519 private"),
        mobile_public = b64(&fixture["identities"]["mobileRelayAuthPublicKey"], "mobile Ed25519 public"),
        mobile_payload = rust_array(&b64(&fixture["mobileSignedPayloadBase64Url"], "mobile signed payload")),
        mobile_signature = hex_bytes(&fixture["mobileSignatureHex"], "mobile signature"),
        zip_public = hex_bytes(&zip215["publicKeyHex"], "ZIP-215 public"),
        zip_message = rust_array(&b64(&zip215["messageBase64Url"], "ZIP-215 message")),
        zip_signature = hex_bytes(&zip215["signatureHex"], "ZIP-215 signature"),
        mobile_x_private = hex_bytes(&xx["testOnlyPrivateMaterial"]["mobileX25519"], "mobile test X25519 private"),
        mobile_x_public = b64(&xx["expectedRemoteStatics"]["responder"], "mobile X25519 public"),
        handshake_hash = rust_array(&hex_bytes(&xx["handshakeHashHex"], "XX handshake hash")),
        sas = sas_words
            .iter()
            .map(|word| serde_json::to_string(text(word, "SAS word")).unwrap())
            .collect::<Vec<_>>()
            .join(", "),
    );
    fs::write(
        PathBuf::from(env::var_os("OUT_DIR").expect("Cargo OUT_DIR")).join("canonical_probe.rs"),
        generated,
    )
    .expect("write generated canonical probe constants");
}
