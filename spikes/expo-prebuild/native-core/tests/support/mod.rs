use base64ct::{Base64UrlUnpadded, Encoding};
use serde_json::Value;
use std::{fs, path::PathBuf};

pub fn vectors() -> Value {
    let path = PathBuf::from(env!("CARGO_MANIFEST_DIR"))
        .join("../node_modules/@mkrate/relay-protocol/dist/conformance/vectors.json");
    serde_json::from_str(&fs::read_to_string(path).expect("canonical vectors must be installed"))
        .expect("canonical vectors must be valid JSON")
}

pub fn class<'a>(vectors: &'a Value, id: &str) -> &'a Value {
    &vectors["classes"][id]
}

pub fn string(value: &Value) -> &str {
    value.as_str().expect("fixture string")
}

pub fn hex_bytes(value: &Value) -> Vec<u8> {
    hex::decode(string(value)).expect("fixture hex")
}

pub fn hex_array<const N: usize>(value: &Value) -> [u8; N] {
    hex_bytes(value)
        .try_into()
        .unwrap_or_else(|_| panic!("expected {N} fixture bytes"))
}

pub fn base64url(value: &Value) -> Vec<u8> {
    Base64UrlUnpadded::decode_vec(string(value)).expect("canonical base64url")
}
