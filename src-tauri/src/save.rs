//! Saves corrected images at full resolution: as a copy with the suffix `_corr` or over
//! the original. Format, color profile and EXIF data are kept.

use std::fs::File;
use std::io::{BufWriter, Write};
use std::path::{Path, PathBuf};

use image::{DynamicImage, ImageFormat};
use photowrench_core::codec::{self, Decoded};
use photowrench_core::correction::{self, Settings};
use photowrench_core::metadata::fix_exif;
use serde::{Deserialize, Serialize};

use crate::imaging::{self, BoxError};

/// Suffix appended to the file name of the copy.
pub const COPY_SUFFIX: &str = "_corr";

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
pub fn save(path: &Path, settings: &Settings, mode: SaveMode) -> Result<PathBuf, BoxError> {
    let dest = match mode {
        SaveMode::Overwrite => path.to_path_buf(),
        SaveMode::Copy => copy_path(path),
    };
    let Decoded {
        image, exif, icc, ..
    } = imaging::load_for_save(path)?;
    let corrected = correction::apply(&image, settings);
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
    codec::encode(img, format, exif, icc, &mut out)?;
    out.flush()?;
    Ok(())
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
            codec::write_jpeg(img, 100, exif, icc, &mut out)?;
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

#[cfg(test)]
mod tests {
    use super::*;
    use image::ImageEncoder;
    use image::codecs::jpeg::JpegEncoder;
    use photowrench_core::edge_stretch::{EdgeStretchMode, EdgeStretchSettings};
    use photowrench_core::metadata::test_util::sample_exif;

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

    fn settings() -> Settings {
        Settings {
            edge_stretch: EdgeStretchSettings {
                mode: EdgeStretchMode::Diagonal,
                ..Default::default()
            },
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

        let Decoded {
            image,
            exif,
            icc: icc_out,
            ..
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
