//! Decoding and encoding. Decoded images are always rotated according to their EXIF
//! orientation; encoding keeps the source format and its metadata.

use std::io::{BufRead, Cursor, Seek, Write};

use image::codecs::jpeg::JpegEncoder;
use image::codecs::png::PngEncoder;
use image::{DynamicImage, ImageDecoder, ImageEncoder, ImageFormat, ImageReader};

use crate::BoxError;

/// JPEG quality when saving. High, so the re-compression is barely noticeable.
pub const JPEG_QUALITY: u8 = 95;

/// Decoded, rotated image with the metadata that is kept when saving.
pub struct Decoded {
    pub image: DynamicImage,
    /// Raw EXIF block (TIFF structure, without "Exif\0\0").
    pub exif: Option<Vec<u8>>,
    pub icc: Option<Vec<u8>>,
    /// Format detected from the content, if any.
    pub format: Option<ImageFormat>,
}

/// Decodes an image with its EXIF data and color profile and applies the EXIF orientation.
pub fn decode<R: BufRead + Seek>(reader: R) -> Result<Decoded, BoxError> {
    let reader = ImageReader::new(reader).with_guessed_format()?;
    let format = reader.format();
    let mut decoder = reader.into_decoder()?;
    let exif = decoder.exif_metadata().ok().flatten();
    let icc = decoder.icc_profile().ok().flatten();
    let orientation = decoder.orientation()?;
    let mut image = DynamicImage::from_decoder(decoder)?;
    image.apply_orientation(orientation);
    Ok(Decoded {
        image,
        exif,
        icc,
        format,
    })
}

/// Decodes an image and applies the EXIF orientation, without keeping metadata.
pub fn decode_oriented<R: BufRead + Seek>(reader: R) -> Result<DynamicImage, BoxError> {
    let mut decoder = ImageReader::new(reader)
        .with_guessed_format()?
        .into_decoder()?;
    let orientation = decoder.orientation()?;
    let mut img = DynamicImage::from_decoder(decoder)?;
    img.apply_orientation(orientation);
    Ok(img)
}

/// Decodes an image from memory (see [`decode`]).
pub fn decode_bytes(bytes: &[u8]) -> Result<Decoded, BoxError> {
    decode(Cursor::new(bytes))
}

pub fn encode_jpeg(img: &DynamicImage, quality: u8) -> Result<Vec<u8>, BoxError> {
    let mut buf = Vec::new();
    JpegEncoder::new_with_quality(&mut buf, quality).encode_image(&img.to_rgb8())?;
    Ok(buf)
}

/// Writes `img` as JPEG with EXIF data and color profile.
pub fn write_jpeg(
    img: &DynamicImage,
    quality: u8,
    exif: Option<Vec<u8>>,
    icc: Option<Vec<u8>>,
    out: impl Write,
) -> Result<(), BoxError> {
    let mut enc = JpegEncoder::new_with_quality(out, quality);
    set_metadata(&mut enc, exif, icc);
    // JPEG has no alpha channel and only 8 bits.
    DynamicImage::ImageRgb8(img.to_rgb8()).write_with_encoder(enc)?;
    Ok(())
}

/// Encodes `img` in `format`. JPEG (quality [`JPEG_QUALITY`]) and PNG keep EXIF data and color
/// profile; other formats are written without metadata (phones practically never produce them).
pub fn encode<W: Write + Seek>(
    img: &DynamicImage,
    format: ImageFormat,
    exif: Option<Vec<u8>>,
    icc: Option<Vec<u8>>,
    out: &mut W,
) -> Result<(), BoxError> {
    match format {
        ImageFormat::Jpeg => write_jpeg(img, JPEG_QUALITY, exif, icc, out)?,
        ImageFormat::Png => {
            let mut enc = PngEncoder::new(out);
            set_metadata(&mut enc, exif, icc);
            img.write_with_encoder(enc)?;
        }
        other => img.write_to(out, other)?,
    }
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

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn round_trips_png_and_jpeg_with_icc() {
        let img = DynamicImage::new_rgb8(30, 20);
        for format in [ImageFormat::Png, ImageFormat::Jpeg] {
            let mut buf = Cursor::new(Vec::new());
            encode(&img, format, None, Some(b"icc".to_vec()), &mut buf).unwrap();
            let d = decode_bytes(buf.get_ref()).unwrap();
            assert_eq!((d.image.width(), d.image.height()), (30, 20));
            assert_eq!(d.format, Some(format));
            assert_eq!(d.icc.as_deref(), Some(&b"icc"[..]));
        }
    }
}
