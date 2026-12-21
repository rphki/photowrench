//! PhotoWrench core: everything the desktop app (`src-tauri`) and the web app (`crates/wasm`)
//! share. No Tauri, file system or OS dependency, so it compiles to WebAssembly.
//!
//! * [`center_bloat`]: Center Bloat Correction (face model, face detection).
//! * [`correction`]: all corrections chained into one mapping, auto crop, CPU warp.
//! * [`edge_stretch`]: Edge Stretch Correction (math).
//! * [`perspective`]: perspective correction (virtual camera rotation, guide line solver).
//! * [`codec`]: decoding with EXIF orientation and metadata, encoding in the source format.
//! * [`metadata`]: EXIF info for the UI and the EXIF fix-up after saving.

pub mod center_bloat;
pub mod codec;
pub mod correction;
pub mod edge_stretch;
pub mod metadata;
pub mod perspective;

pub type BoxError = Box<dyn std::error::Error + Send + Sync>;

/// Calls `f(row, pixels)` for every row of an interleaved image buffer, in parallel with the
/// `parallel` feature, otherwise one row after another.
pub(crate) fn for_each_row<T: Send>(
    buf: &mut [T],
    row_len: usize,
    f: impl Fn(usize, &mut [T]) + Send + Sync,
) {
    #[cfg(feature = "parallel")]
    {
        use rayon::prelude::*;
        buf.par_chunks_mut(row_len)
            .enumerate()
            .for_each(|(row, dst)| f(row, dst));
    }
    #[cfg(not(feature = "parallel"))]
    for (row, dst) in buf.chunks_mut(row_len).enumerate() {
        f(row, dst);
    }
}
