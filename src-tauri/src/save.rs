//! Saves corrected images at full resolution: as a copy with the suffix `_corr` or over
//! the original. Format, color profile and EXIF data are kept.

use std::fs::File;
use std::io::BufWriter;
use std::path::{Path, PathBuf};

use image::codecs::jpeg::JpegEncoder;
use image::codecs::png::PngEncoder;
use image::{DynamicImage, ImageEncoder, ImageFormat};
use serde::{Deserialize, Serialize};

use crate::edge_stretch::{self, EdgeStretchSettings};
use crate::imaging::{self, BoxError, Loaded};

/// Suffix appended to the file name of the copy.
pub const COPY_SUFFIX: &str = "_corr";
/// JPEG quality when saving. High, so the re-compression is barely noticeable.
const JPEG_QUALITY: u8 = 95;

#[derive(Deserialize, Clone, Copy, Debug, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum SaveMode {
    /// Replace the original.
    Overwrite,
    /// Put a copy `<name>_corr.<ext>` next to it.
    Copy,
}

/// What the save dialog needs to show.
#[derive(Serialize, Debug)]
#[serde(rename_all = "camelCase")]
pub struct SaveTarget {
    pub copy_path: String,
    pub copy_name: String,
    /// The copy already exists and would be replaced.
    pub copy_exists: bool,
}

/// Path of the copy: `IMG_1234.HEIC` → `IMG_1234_corr.HEIC`.
pub fn copy_path(path: &Path) -> PathBuf {
    let stem = path
        .file_stem()
        .map(|s| s.to_string_lossy())
        .unwrap_or_default();
    let name = match path.extension() {
        Some(ext) => format!("{stem}{COPY_SUFFIX}.{}", ext.to_string_lossy()),
        None => format!("{stem}{COPY_SUFFIX}"),
    };
    path.with_file_name(name)
}

pub fn target(path: &Path) -> SaveTarget {
    let copy = copy_path(path);
    SaveTarget {
        copy_name: copy
            .file_name()
            .map(|n| n.to_string_lossy().to_string())
            .unwrap_or_default(),
        copy_exists: copy.exists(),
        copy_path: copy.to_string_lossy().to_string(),
    }
}

/// Computes the correction at full resolution and writes the result. Returns the target path.
pub fn save(
    path: &Path,
    settings: &EdgeStretchSettings,
    mode: SaveMode,
) -> Result<PathBuf, BoxError> {
    let dest = match mode {
        SaveMode::Overwrite => path.to_path_buf(),
        SaveMode::Copy => copy_path(path),
    };
    let Loaded { image, exif, icc } = imaging::load_for_save(path)?;
    let corrected = edge_stretch::apply(&image, settings);
    // The pixels are already rotated: reset the orientation, update the dimensions,
    // drop the embedded (uncorrected) thumbnail.
    let exif = exif.map(|mut e| {
        fix_exif(&mut e, corrected.width(), corrected.height());
        e
    });
    write_atomic(&dest, |tmp| encode(&corrected, &dest, tmp, exif, icc))?;
    Ok(dest)
}

/// Writes to a hidden file in the same folder first and then renames it, so the original
/// stays intact if something goes wrong.
fn write_atomic(
    dest: &Path,
    write: impl FnOnce(&Path) -> Result<(), BoxError>,
) -> Result<(), BoxError> {
    let dir = dest
        .parent()
        .ok_or(crate::i18n::tr(crate::i18n::Msg::TargetFolderMissing))?;
    let ext = dest
        .extension()
        .map(|e| e.to_string_lossy().to_string())
        .unwrap_or_default();
    let tmp = dir.join(format!(".photowrench-{}.tmp.{ext}", std::process::id()));
    let result = write(&tmp).and_then(|_| std::fs::rename(&tmp, dest).map_err(Into::into));
    if result.is_err() {
        let _ = std::fs::remove_file(&tmp);
    }
    result
}

fn encode(
    img: &DynamicImage,
    dest: &Path,
    tmp: &Path,
    exif: Option<Vec<u8>>,
    icc: Option<Vec<u8>>,
) -> Result<(), BoxError> {
    if imaging::is_heif(dest) {
        return encode_heif(img, tmp, exif, icc);
    }
    let format = ImageFormat::from_path(dest)?;
    let mut out = BufWriter::new(File::create(tmp)?);
    match format {
        ImageFormat::Jpeg => {
            let mut enc = JpegEncoder::new_with_quality(&mut out, JPEG_QUALITY);
            set_metadata(&mut enc, exif, icc);
            // JPEG has no alpha channel and only 8 bits.
            DynamicImage::ImageRgb8(img.to_rgb8()).write_with_encoder(enc)?;
        }
        ImageFormat::Png => {
            let mut enc = PngEncoder::new(&mut out);
            set_metadata(&mut enc, exif, icc);
            img.write_with_encoder(enc)?;
        }
        // Other formats without metadata; phones practically never produce them.
        other => img.write_to(&mut out, other)?,
    }
    use std::io::Write;
    out.flush()?;
    Ok(())
}

fn set_metadata(enc: &mut impl ImageEncoder, exif: Option<Vec<u8>>, icc: Option<Vec<u8>>) {
    if let Some(icc) = icc {
        let _ = enc.set_icc_profile(icc);
    }
    if let Some(exif) = exif {
        let _ = enc.set_exif_metadata(exif);
    }
}

/// HEIC: write a JPEG with all metadata first, then convert it with `sips` (macOS).
#[cfg(target_os = "macos")]
fn encode_heif(
    img: &DynamicImage,
    tmp: &Path,
    exif: Option<Vec<u8>>,
    icc: Option<Vec<u8>>,
) -> Result<(), BoxError> {
    let jpeg_tmp = tmp.with_extension("jpg");
    let result = (|| -> Result<(), BoxError> {
        {
            let mut out = BufWriter::new(File::create(&jpeg_tmp)?);
            let mut enc = JpegEncoder::new_with_quality(&mut out, 100);
            set_metadata(&mut enc, exif, icc);
            DynamicImage::ImageRgb8(img.to_rgb8()).write_with_encoder(enc)?;
            use std::io::Write;
            out.flush()?;
        }
        let status = std::process::Command::new("/usr/bin/sips")
            .args(["-s", "format", "heic", "-s", "formatOptions", "high"])
            .arg(&jpeg_tmp)
            .arg("--out")
            .arg(tmp)
            .stdout(std::process::Stdio::null())
            .stderr(std::process::Stdio::null())
            .status()?;
        if !status.success() || !tmp.exists() {
            return Err(crate::i18n::tr(crate::i18n::Msg::HeicSaveFailed).into());
        }
        Ok(())
    })();
    let _ = std::fs::remove_file(&jpeg_tmp);
    result
}

#[cfg(not(target_os = "macos"))]
fn encode_heif(
    _img: &DynamicImage,
    _tmp: &Path,
    _exif: Option<Vec<u8>>,
    _icc: Option<Vec<u8>>,
) -> Result<(), BoxError> {
    Err(crate::i18n::tr(crate::i18n::Msg::HeicSaveUnsupported).into())
}

// ---------------------------------------------------------------------------------------------
// EXIF fix-up. `exif` is the raw TIFF block (starting with "II*\0" or "MM\0*").

const TAG_ORIENTATION: u16 = 0x0112;
const TAG_EXIF_IFD: u16 = 0x8769;
const TAG_PIXEL_X: u16 = 0xA002;
const TAG_PIXEL_Y: u16 = 0xA003;
const TYPE_SHORT: u16 = 3;
const TYPE_LONG: u16 = 4;

struct Tiff<'a> {
    buf: &'a mut [u8],
    little: bool,
}

impl Tiff<'_> {
    fn u16(&self, at: usize) -> Option<u16> {
        let b: [u8; 2] = self.buf.get(at..at + 2)?.try_into().ok()?;
        Some(if self.little {
            u16::from_le_bytes(b)
        } else {
            u16::from_be_bytes(b)
        })
    }
    fn u32(&self, at: usize) -> Option<u32> {
        let b: [u8; 4] = self.buf.get(at..at + 4)?.try_into().ok()?;
        Some(if self.little {
            u32::from_le_bytes(b)
        } else {
            u32::from_be_bytes(b)
        })
    }
    fn put_u16(&mut self, at: usize, v: u16) {
        let b = if self.little {
            v.to_le_bytes()
        } else {
            v.to_be_bytes()
        };
        if let Some(dst) = self.buf.get_mut(at..at + 2) {
            dst.copy_from_slice(&b);
        }
    }
    fn put_u32(&mut self, at: usize, v: u32) {
        let b = if self.little {
            v.to_le_bytes()
        } else {
            v.to_be_bytes()
        };
        if let Some(dst) = self.buf.get_mut(at..at + 4) {
            dst.copy_from_slice(&b);
        }
    }
    /// Offsets of an IFD's entries and the position of the pointer to the next IFD.
    fn entries(&self, ifd: usize) -> Option<(Vec<usize>, usize)> {
        let n = self.u16(ifd)? as usize;
        let entries: Vec<usize> = (0..n).map(|i| ifd + 2 + 12 * i).collect();
        let next = ifd + 2 + 12 * n;
        (next + 4 <= self.buf.len()).then_some((entries, next))
    }
    /// Sets a number (SHORT or LONG, one value) in place.
    fn set_number(&mut self, entry: usize, v: u32) {
        match self.u16(entry + 2) {
            Some(TYPE_SHORT) => self.put_u16(entry + 8, v.min(u16::MAX as u32) as u16),
            Some(TYPE_LONG) => self.put_u32(entry + 8, v),
            _ => {}
        }
    }
}

/// Sets the orientation to "normal", writes the pixel dimensions and unlinks the thumbnail
/// (IFD1). Unknown or broken data is left unchanged.
pub fn fix_exif(exif: &mut [u8], width: u32, height: u32) {
    let little = match exif.get(0..4) {
        Some([b'I', b'I', 42, 0]) => true,
        Some([b'M', b'M', 0, 42]) => false,
        _ => return,
    };
    let mut t = Tiff { buf: exif, little };
    let Some(ifd0) = t.u32(4).map(|o| o as usize) else {
        return;
    };
    let Some((entries, next)) = t.entries(ifd0) else {
        return;
    };
    let mut exif_ifd = None;
    for e in entries {
        match t.u16(e) {
            Some(TAG_ORIENTATION) => t.set_number(e, 1),
            Some(TAG_EXIF_IFD) => exif_ifd = t.u32(e + 8).map(|o| o as usize),
            _ => {}
        }
    }
    // No IFD1 any more: the embedded thumbnail shows the uncorrected image.
    t.put_u32(next, 0);

    if let Some((entries, _)) = exif_ifd.and_then(|o| t.entries(o)) {
        for e in entries {
            match t.u16(e) {
                Some(TAG_PIXEL_X) => t.set_number(e, width),
                Some(TAG_PIXEL_Y) => t.set_number(e, height),
                _ => {}
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::edge_stretch::EdgeStretchMode;

    /// Minimal EXIF block (little endian): IFD0 with Orientation=6 and a pointer to the
    /// Exif IFD, an Exif IFD with PixelX/YDimension, plus an IFD1.
    fn sample_exif() -> Vec<u8> {
        let mut b = Vec::new();
        b.extend_from_slice(b"II*\0");
        b.extend_from_slice(&8u32.to_le_bytes());
        // IFD0 @8: 2 entries
        b.extend_from_slice(&2u16.to_le_bytes());
        let entry = |b: &mut Vec<u8>, tag: u16, ty: u16, val: u32| {
            b.extend_from_slice(&tag.to_le_bytes());
            b.extend_from_slice(&ty.to_le_bytes());
            b.extend_from_slice(&1u32.to_le_bytes());
            if ty == TYPE_SHORT {
                b.extend_from_slice(&(val as u16).to_le_bytes());
                b.extend_from_slice(&[0, 0]);
            } else {
                b.extend_from_slice(&val.to_le_bytes());
            }
        };
        entry(&mut b, TAG_ORIENTATION, TYPE_SHORT, 6);
        entry(&mut b, TAG_EXIF_IFD, TYPE_LONG, 38);
        b.extend_from_slice(&68u32.to_le_bytes()); // next IFD (IFD1) @68
        // Exif IFD @38
        b.extend_from_slice(&2u16.to_le_bytes());
        entry(&mut b, TAG_PIXEL_X, TYPE_LONG, 4032);
        entry(&mut b, TAG_PIXEL_Y, TYPE_SHORT, 3024);
        b.extend_from_slice(&0u32.to_le_bytes());
        // IFD1 @68: empty
        b.extend_from_slice(&0u16.to_le_bytes());
        b.extend_from_slice(&0u32.to_le_bytes());
        b
    }

    #[test]
    fn copy_name_gets_suffix() {
        assert_eq!(
            copy_path(Path::new("/a/IMG_1.HEIC")),
            PathBuf::from("/a/IMG_1_corr.HEIC")
        );
        assert_eq!(
            copy_path(Path::new("/a/x.y.jpg")),
            PathBuf::from("/a/x.y_corr.jpg")
        );
    }

    #[test]
    fn fixes_orientation_dimensions_and_thumbnail() {
        let mut e = sample_exif();
        fix_exif(&mut e, 3024, 4032);
        let t = Tiff {
            buf: &mut e,
            little: true,
        };
        assert_eq!(t.u16(8 + 2 + 8), Some(1)); // Orientation
        assert_eq!(t.u32(8 + 2 + 24), Some(0)); // no IFD1
        assert_eq!(t.u32(38 + 2 + 8), Some(3024)); // PixelX
        assert_eq!(t.u16(38 + 2 + 12 + 8), Some(4032)); // PixelY
        assert_eq!(
            image::metadata::Orientation::from_exif_chunk(&e),
            Some(image::metadata::Orientation::NoTransforms)
        );
    }

    #[test]
    fn ignores_garbage() {
        let mut e = vec![1, 2, 3];
        fix_exif(&mut e, 1, 1);
        let mut e = b"II*\0\xff\xff\xff\xff".to_vec();
        fix_exif(&mut e, 1, 1);
    }

    fn settings() -> EdgeStretchSettings {
        EdgeStretchSettings {
            mode: EdgeStretchMode::Diagonal,
            ..Default::default()
        }
    }

    #[test]
    fn saves_jpeg_copy_with_exif_and_icc() {
        let dir = std::env::temp_dir().join(format!("pw-save-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let src = dir.join("IMG.jpg");
        // Portrait: stored as 60x40 with Orientation=6 → shown as 40x60.
        let icc = b"fake-icc-profile".to_vec();
        {
            let mut out = File::create(&src).unwrap();
            let mut enc = JpegEncoder::new_with_quality(&mut out, 90);
            enc.set_icc_profile(icc.clone()).unwrap();
            enc.set_exif_metadata(sample_exif()).unwrap();
            DynamicImage::new_rgb8(60, 40)
                .write_with_encoder(enc)
                .unwrap();
        }

        assert!(!target(&src).copy_exists);
        let dest = save(&src, &settings(), SaveMode::Copy).unwrap();
        assert_eq!(dest, dir.join("IMG_corr.jpg"));
        assert!(target(&src).copy_exists);

        let Loaded {
            image,
            exif,
            icc: icc_out,
        } = imaging::load_for_save(&dest).unwrap();
        assert_eq!((image.width(), image.height()), (40, 60));
        let exif = exif.unwrap();
        assert_eq!(
            image::metadata::Orientation::from_exif_chunk(&exif),
            Some(image::metadata::Orientation::NoTransforms)
        );
        assert_eq!(icc_out.as_deref(), Some(icc.as_slice()));
        // No temporary files left behind.
        assert_eq!(std::fs::read_dir(&dir).unwrap().count(), 2);

        // Overwriting replaces the original.
        let dest = save(&src, &settings(), SaveMode::Overwrite).unwrap();
        assert_eq!(dest, src);
        let img = image::open(&src).unwrap();
        assert_eq!((img.width(), img.height()), (40, 60));

        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn saves_png_keeping_16_bit() {
        let dir = std::env::temp_dir().join(format!("pw-save-png-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let src = dir.join("a.png");
        DynamicImage::new_rgb16(50, 30).save(&src).unwrap();
        let dest = save(&src, &settings(), SaveMode::Copy).unwrap();
        let img = image::open(&dest).unwrap();
        assert_eq!((img.width(), img.height()), (50, 30));
        assert!(matches!(img, DynamicImage::ImageRgb16(_)));
        let _ = std::fs::remove_dir_all(&dir);
    }
}
