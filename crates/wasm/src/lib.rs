//! WebAssembly bindings of `photowrench-core` for the web app. Each function takes and returns
//! plain JavaScript values (settings as objects in the same camelCase shape the desktop app's
//! Tauri commands use), so the frontend can call desktop and web through one interface.
//!
//! Build: `npm run build:wasm` (see `scripts/build-wasm.sh`).

use std::io::Cursor;

use photowrench_core::codec;
use photowrench_core::edge_stretch::{self, EdgeStretchSettings, Mapping};
use photowrench_core::metadata;
use wasm_bindgen::prelude::*;

fn to_js<T: serde::Serialize>(value: &T) -> Result<JsValue, JsError> {
    value
        .serialize(&serde_wasm_bindgen::Serializer::json_compatible())
        .map_err(|e| JsError::new(&e.to_string()))
}

fn from_js<T: serde::de::DeserializeOwned>(value: JsValue) -> Result<T, JsError> {
    serde_wasm_bindgen::from_value(value).map_err(|e| JsError::new(&e.to_string()))
}

/// Shader constants for the GPU preview (same as the `edge_stretch_mapping` command).
#[wasm_bindgen(js_name = edgeStretchMapping)]
pub fn edge_stretch_mapping(
    settings: JsValue,
    width: u32,
    height: u32,
) -> Result<JsValue, JsError> {
    let settings: EdgeStretchSettings = from_js(settings)?;
    to_js(&Mapping::new(&settings, width, height))
}

/// Image size and EXIF data (same as the `image_info` command).
#[wasm_bindgen(js_name = imageInfo)]
pub fn image_info(bytes: &[u8]) -> Result<JsValue, JsError> {
    to_js(&metadata::read_info(Cursor::new(bytes)))
}

/// Applies the correction at full resolution and encodes the result in the source format,
/// keeping EXIF data (fixed up like on the desktop) and the color profile.
#[wasm_bindgen]
pub fn render(bytes: &[u8], settings: JsValue) -> Result<Vec<u8>, JsError> {
    let settings: EdgeStretchSettings = from_js(settings)?;
    let decoded = codec::decode_bytes(bytes).map_err(|e| JsError::new(&e.to_string()))?;
    let format = decoded
        .format
        .ok_or_else(|| JsError::new("unknown image format"))?;
    let corrected = edge_stretch::apply(&decoded.image, &settings);
    drop(decoded.image);
    let exif = decoded.exif.map(|mut e| {
        metadata::fix_exif(&mut e, corrected.width(), corrected.height());
        e
    });
    let mut out = Cursor::new(Vec::new());
    codec::encode(&corrected, format, exif, decoded.icc, &mut out)
        .map_err(|e| JsError::new(&e.to_string()))?;
    Ok(out.into_inner())
}
