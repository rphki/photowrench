//! Image metadata: the EXIF values shown in the UI and the EXIF fix-up after a correction.

use std::io::{BufRead, Seek};

use image::ImageReader;
use serde::Serialize;

#[derive(Serialize, Default, Debug)]
#[serde(rename_all = "camelCase")]
pub struct ImageInfo {
    pub width: Option<u32>,
    pub height: Option<u32>,
    pub date_taken: Option<String>,
    pub camera: Option<String>,
    pub lens: Option<String>,
    pub focal_length: Option<String>,
    pub focal_length_35mm: Option<u32>,
    pub aperture: Option<String>,
    pub exposure_time: Option<String>,
    pub iso: Option<u32>,
}

/// Reads the EXIF block. Some programs write slightly malformed ones: keep the readable fields.
fn read_exif<R: BufRead + Seek>(reader: &mut R) -> Option<exif::Exif> {
    exif::Reader::new()
        .continue_on_error(true)
        .read_from_container(reader)
        .or_else(|e| e.distill_partial_result(|_| {}))
        .ok()
}

/// Text of an EXIF field, without the quotes `display_value` adds.
fn text(exif: &exif::Exif, tag: exif::Tag) -> Option<String> {
    exif.get_field(tag, exif::In::PRIMARY)
        .map(|f| {
            f.display_value()
                .to_string()
                .trim_matches('"')
                .trim()
                .to_string()
        })
        .filter(|s| !s.is_empty())
}

fn date_taken(exif: &exif::Exif) -> Option<String> {
    text(exif, exif::Tag::DateTimeOriginal).or_else(|| text(exif, exif::Tag::DateTime))
}

/// Only the date taken, for sorting many images.
pub fn read_date_taken<R: BufRead + Seek>(mut reader: R) -> Option<String> {
    date_taken(&read_exif(&mut reader)?)
}

/// Reads the image size and the most important EXIF data. Missing values stay empty.
pub fn read_info<R: BufRead + Seek>(mut reader: R) -> ImageInfo {
    let mut info = ImageInfo::default();

    let exif = read_exif(&mut reader);

    let mut rotated = false;
    if let Some(exif) = &exif {
        use exif::{In, Tag, Value};
        let text = |tag: Tag| text(exif, tag);
        let uint = |tag: Tag| {
            exif.get_field(tag, In::PRIMARY)
                .and_then(|f| f.value.get_uint(0))
        };

        info.date_taken = date_taken(exif);
        info.camera = match (text(Tag::Make), text(Tag::Model)) {
            (Some(make), Some(model)) if model.starts_with(&make) => Some(model),
            (Some(make), Some(model)) => Some(format!("{make} {model}")),
            (make, model) => model.or(make),
        };
        info.lens = text(Tag::LensModel);
        info.focal_length =
            exif.get_field(Tag::FocalLength, In::PRIMARY)
                .and_then(|f| match &f.value {
                    Value::Rational(v) if !v.is_empty() => Some(format!("{:.1} mm", v[0].to_f64())),
                    _ => None,
                });
        info.focal_length_35mm = uint(Tag::FocalLengthIn35mmFilm);
        info.aperture = exif
            .get_field(Tag::FNumber, In::PRIMARY)
            .and_then(|f| match &f.value {
                Value::Rational(v) if !v.is_empty() => Some(format!("f/{:.1}", v[0].to_f64())),
                _ => None,
            });
        info.exposure_time = text(Tag::ExposureTime).map(|s| format!("{s} s"));
        info.iso = uint(Tag::PhotographicSensitivity);
        info.width = uint(Tag::PixelXDimension);
        info.height = uint(Tag::PixelYDimension);
        rotated = matches!(uint(Tag::Orientation), Some(5..=8));
    }

    let dimensions = reader
        .rewind()
        .ok()
        .and_then(|_| ImageReader::new(reader).with_guessed_format().ok())
        .and_then(|r| r.into_dimensions().ok());
    if let Some((w, h)) = dimensions {
        info.width = Some(w);
        info.height = Some(h);
    }
    if rotated {
        std::mem::swap(&mut info.width, &mut info.height);
    }
    info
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

/// Test data shared with the desktop app's tests (feature `test-util`).
#[cfg(any(test, feature = "test-util"))]
pub mod test_util {
    use super::*;

    /// Minimal EXIF block (little endian): IFD0 with Orientation=6 and a pointer to the
    /// Exif IFD, an Exif IFD with PixelX/YDimension, plus an IFD1.
    pub fn sample_exif() -> Vec<u8> {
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
}

#[cfg(test)]
mod tests {
    use super::test_util::sample_exif;
    use super::*;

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

    #[test]
    fn reads_date_taken_from_malformed_exif() {
        let mut b = b"II*\0\x08\0\0\0".to_vec();
        // IFD0 @8: pointer to the Exif IFD @26
        b.extend_from_slice(&[1, 0, 0x69, 0x87, 4, 0, 1, 0, 0, 0, 26, 0, 0, 0, 0, 0, 0, 0]);
        // Exif IFD: DateTimeOriginal (20 characters @44), then an IFD pointer that must be zero
        b.extend_from_slice(&[1, 0, 0x03, 0x90, 2, 0, 20, 0, 0, 0, 44, 0, 0, 0, 9, 9, 0, 0]);
        b.extend_from_slice(b"2020:05:03 10:00:00\0");
        assert_eq!(
            read_date_taken(std::io::Cursor::new(b)).as_deref(),
            Some("2020-05-03 10:00:00")
        );
        assert_eq!(read_date_taken(std::io::Cursor::new(b"no image")), None);
    }

    #[test]
    fn reads_dimensions_without_exif() {
        let mut buf = std::io::Cursor::new(Vec::new());
        image::DynamicImage::new_rgb8(30, 20)
            .write_to(&mut buf, image::ImageFormat::Png)
            .unwrap();
        buf.set_position(0);
        let info = read_info(buf);
        assert_eq!((info.width, info.height), (Some(30), Some(20)));
        assert_eq!(info.camera, None);
    }
}
