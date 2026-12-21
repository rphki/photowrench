//! All corrections combined into one mapping, so the image is resampled only once.
//!
//! Forward order (what happens to the photo): Center Bloat Correction (in the coordinates of the
//! photo) → perspective (virtual camera rotation) → Edge Stretch Correction → aspect → auto crop
//! zoom. The warp needs the inverse, so [`Mapping::source_of`] runs the steps backwards for every
//! output pixel:
//!
//! `output → ÷ zoom → ÷ aspect → edge_stretch⁻¹ → H⁻¹ → faces⁻¹ → original`
//!
//! Coordinates are normalised to half the image diagonal and relative to the image center
//! (x right, y down), which makes everything independent of the resolution.
//! The GPU preview shader (`src/lib/correctionShader.ts`) implements the same chain; the
//! [`Mapping`] struct is exactly what it receives as uniforms.

use image::{DynamicImage, ImageBuffer, Pixel};
use serde::{Deserialize, Serialize};

use crate::center_bloat::{self, CenterBloatSettings, FaceMapping};
use crate::edge_stretch::{EdgeMapping, EdgeStretchSettings};
use crate::perspective::{self, Mat3, PerspectiveSettings};

/// Diagonal of the 35 mm film format (36 × 24 mm) in mm.
pub const FULL_FRAME_DIAGONAL_MM: f64 = 43.266_615;
/// Focal length when the photo has no EXIF value: main camera of current smartphones.
pub const DEFAULT_FOCAL_LENGTH_35MM: f64 = 26.0;

/// Settings of all corrections. Same shape as `CorrectionSettings` in `src/lib/correction.ts`.
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Settings {
    /// Focal length as 35 mm equivalent in mm, used by every correction.
    pub focal_length_35mm: f64,
    /// Enlarge the image just enough that no empty borders remain.
    pub auto_crop: bool,
    pub edge_stretch: EdgeStretchSettings,
    pub perspective: PerspectiveSettings,
    pub center_bloat: CenterBloatSettings,
}

impl Default for Settings {
    fn default() -> Self {
        Self {
            focal_length_35mm: DEFAULT_FOCAL_LENGTH_35MM,
            auto_crop: true,
            edge_stretch: EdgeStretchSettings::default(),
            perspective: PerspectiveSettings::default(),
            center_bloat: CenterBloatSettings::default(),
        }
    }
}

impl Settings {
    /// True if at least one correction changes the image.
    pub fn is_active(&self) -> bool {
        EdgeMapping::new(&self.edge_stretch).mode != 0
            || !self.perspective.is_identity()
            || self.center_bloat.is_active()
    }

    /// Focal length in units of half the image diagonal.
    pub fn focal(&self) -> f64 {
        2.0 * self.focal_length_35mm.clamp(8.0, 300.0) / FULL_FRAME_DIAGONAL_MM
    }
}

/// Constants derived from the settings and the image size, used by both CPU and GPU.
#[derive(Serialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Mapping {
    /// False if nothing is corrected (the original is shown).
    pub active: bool,
    /// Focal length in units of half the image diagonal.
    pub focal: f64,
    /// Zoom of the result: < 1 enlarges to crop away empty borders.
    pub scale: f64,
    /// Half image width and height in normalised coordinates (`half_w² + half_h² = 1`).
    pub half_w: f64,
    pub half_h: f64,
    /// Aspect factors (x, y) applied after the correction.
    pub aspect: [f64; 2],
    pub edge: EdgeMapping,
    /// Inverse perspective homography (corrected → original), row-major.
    pub homography: Mat3,
    /// Center Bloat Correction, one entry per face (at most `center_bloat::MAX_FACES`).
    pub faces: Vec<FaceMapping>,
}

impl Mapping {
    pub fn new(settings: &Settings, width: u32, height: u32) -> Self {
        let diag = (width as f64).hypot(height as f64).max(1.0);
        let focal = settings.focal();
        let (ax, ay) = settings.perspective.aspect_factors();
        let mut mapping = Mapping {
            active: settings.is_active(),
            focal,
            scale: 1.0,
            half_w: width as f64 / diag,
            half_h: height as f64 / diag,
            aspect: [ax, ay],
            edge: EdgeMapping::new(&settings.edge_stretch),
            homography: if settings.perspective.is_identity() {
                perspective::IDENTITY
            } else {
                settings.perspective.inverse(focal)
            },
            faces: center_bloat::mappings(&settings.center_bloat, focal),
        };
        if mapping.active && settings.auto_crop {
            mapping.scale = mapping.fill_scale();
        }
        mapping
    }

    /// Maps a point of the result to its point in the original (both normalised).
    /// `None` if the point has no source.
    pub fn source_of(&self, x: f64, y: f64) -> Option<(f64, f64)> {
        if !self.active {
            return Some((x, y));
        }
        let (x, y) = (
            x * self.scale / self.aspect[0],
            y * self.scale / self.aspect[1],
        );
        let (x, y) = self.edge.source_of(self.focal, x, y)?;
        let (x, y) = perspective::apply(&self.homography, x, y)?;
        Some(center_bloat::source_of(&self.faces, x, y))
    }

    fn inside_source(&self, x: f64, y: f64) -> bool {
        const EPS: f64 = 1e-9;
        matches!(self.source_of(x, y), Some((sx, sy))
            if sx.abs() <= self.half_w + EPS && sy.abs() <= self.half_h + EPS)
    }

    /// Largest zoom factor at which the whole border of the result lies inside the original.
    fn fill_scale(&self) -> f64 {
        const STEPS: usize = 64;
        let edge_inside = |m: &Mapping| {
            (0..=STEPS).all(|i| {
                let t = i as f64 / STEPS as f64;
                let x = -m.half_w + 2.0 * m.half_w * t;
                let y = -m.half_h + 2.0 * m.half_h * t;
                m.inside_source(x, m.half_h)
                    && m.inside_source(x, -m.half_h)
                    && m.inside_source(m.half_w, y)
                    && m.inside_source(-m.half_w, y)
            })
        };
        let mut probe = self.clone();
        let (mut lo, mut hi) = (0.0_f64, 1.0_f64);
        probe.scale = 1.0;
        if edge_inside(&probe) {
            return 1.0;
        }
        for _ in 0..40 {
            let mid = 0.5 * (lo + hi);
            probe.scale = mid;
            if edge_inside(&probe) {
                lo = mid;
            } else {
                hi = mid;
            }
        }
        lo.max(0.05)
    }
}

/// Applies all corrections at full resolution. Pixels without a source become black
/// (transparent with alpha).
pub fn apply(img: &DynamicImage, settings: &Settings) -> DynamicImage {
    let mapping = Mapping::new(settings, img.width(), img.height());
    if !mapping.active {
        return img.clone();
    }
    use DynamicImage::*;
    match img {
        ImageRgb8(b) => ImageRgb8(warp(b, &mapping)),
        ImageRgba8(b) => ImageRgba8(warp(b, &mapping)),
        ImageRgb16(b) => ImageRgb16(warp(b, &mapping)),
        ImageRgba16(b) => ImageRgba16(warp(b, &mapping)),
        ImageRgb32F(b) => ImageRgb32F(warp(b, &mapping)),
        ImageRgba32F(b) => ImageRgba32F(warp(b, &mapping)),
        other => {
            let color = other.color();
            let wide = color.bits_per_pixel() / color.channel_count() as u16 > 8;
            match (wide, color.has_alpha()) {
                (false, false) => ImageRgb8(warp(&other.to_rgb8(), &mapping)),
                (false, true) => ImageRgba8(warp(&other.to_rgba8(), &mapping)),
                (true, false) => ImageRgb16(warp(&other.to_rgb16(), &mapping)),
                (true, true) => ImageRgba16(warp(&other.to_rgba16(), &mapping)),
            }
        }
    }
}

fn warp<P>(
    src: &ImageBuffer<P, Vec<P::Subpixel>>,
    mapping: &Mapping,
) -> ImageBuffer<P, Vec<P::Subpixel>>
where
    P: Pixel + Send + Sync,
    P::Subpixel: Send + Sync,
{
    let (w, h) = src.dimensions();
    let diag = (w as f64).hypot(h as f64);
    let half = 0.5 * diag;
    let (cx, cy) = (0.5 * w as f64, 0.5 * h as f64);
    let mut out = ImageBuffer::<P, Vec<P::Subpixel>>::new(w, h);
    let channels = P::CHANNEL_COUNT as usize;
    let row_len = w as usize * channels;

    crate::for_each_row(&mut out, row_len, |row, dst| {
        // Pixel center, normalised to half the diagonal.
        let y = (row as f64 + 0.5 - cy) / half;
        for col in 0..w as usize {
            let x = (col as f64 + 0.5 - cx) / half;
            let Some((sx, sy)) = mapping.source_of(x, y) else {
                continue;
            };
            // Back to pixel coordinates; interpolate_bilinear expects origins, not centers.
            let px = sx * half + cx - 0.5;
            let py = sy * half + cy - 0.5;
            if px < -0.5 || py < -0.5 || px > w as f64 - 0.5 || py > h as f64 - 0.5 {
                continue;
            }
            let px = px.clamp(0.0, (w - 1) as f64) as f32;
            let py = py.clamp(0.0, (h - 1) as f64) as f32;
            if let Some(p) = image::imageops::interpolate_bilinear(src, px, py) {
                dst[col * channels..(col + 1) * channels].copy_from_slice(p.channels());
            }
        }
    });
    out
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::edge_stretch::EdgeStretchMode;

    fn with_mode(mode: EdgeStretchMode) -> Settings {
        Settings {
            edge_stretch: EdgeStretchSettings {
                mode,
                ..Default::default()
            },
            ..Default::default()
        }
    }

    fn tilted() -> Settings {
        Settings {
            perspective: PerspectiveSettings {
                vertical: 40.0,
                rotation: 3.0,
                ..Default::default()
            },
            ..Default::default()
        }
    }

    #[test]
    fn nothing_active_is_identity() {
        let m = Mapping::new(&Settings::default(), 4032, 3024);
        assert!(!m.active);
        assert_eq!(m.source_of(0.3, -0.2), Some((0.3, -0.2)));
        assert_eq!(m.scale, 1.0);
    }

    #[test]
    fn zero_perspective_keeps_edge_stretch_unchanged() {
        // The edge stretch alone behaves as before the perspective step existed.
        let s = Settings {
            auto_crop: false,
            ..with_mode(EdgeStretchMode::Diagonal)
        };
        let m = Mapping::new(&s, 4032, 3024);
        let direct = EdgeMapping::new(&s.edge_stretch).source_of(s.focal(), 0.5, 0.3);
        assert_eq!(m.source_of(0.5, 0.3), direct);
    }

    #[test]
    fn auto_crop_fills_the_frame() {
        let mut settings: Vec<Settings> = [
            EdgeStretchMode::HorizontalVertical,
            EdgeStretchMode::Diagonal,
        ]
        .into_iter()
        .map(|mode| Settings {
            edge_stretch: EdgeStretchSettings {
                mode,
                vertical: 100.0,
                horizontal: 200.0,
                diagonal: 200.0,
            },
            ..Default::default()
        })
        .collect();
        settings.push(tilted());
        settings.push(Settings {
            edge_stretch: EdgeStretchSettings {
                mode: EdgeStretchMode::Diagonal,
                ..Default::default()
            },
            perspective: PerspectiveSettings {
                horizontal: -30.0,
                aspect: 30.0,
                ..Default::default()
            },
            ..Default::default()
        });
        for s in settings {
            let m = Mapping::new(&s, 4032, 3024);
            assert!(m.scale < 1.0, "{s:?}");
            for (x, y) in [
                (m.half_w, m.half_h),
                (-m.half_w, m.half_h),
                (m.half_w, -m.half_h),
                (-m.half_w, -m.half_h),
                (m.half_w, 0.0),
                (0.0, -m.half_h),
            ] {
                let (sx, sy) = m.source_of(x, y).unwrap();
                assert!(
                    sx.abs() <= m.half_w + 1e-6 && sy.abs() <= m.half_h + 1e-6,
                    "{s:?}"
                );
            }
        }
    }

    #[test]
    fn mapping_is_resolution_independent() {
        let s = tilted();
        let a = Mapping::new(&s, 4032, 3024);
        let b = Mapping::new(&s, 2048, 1536);
        assert!((a.scale - b.scale).abs() < 1e-9);
    }

    #[test]
    fn apply_keeps_size_and_centre_pixel() {
        let mut img = image::RgbImage::new(301, 201);
        for (x, y, p) in img.enumerate_pixels_mut() {
            *p = image::Rgb([(x % 256) as u8, (y % 256) as u8, 128]);
        }
        let img = DynamicImage::ImageRgb8(img);
        let out = apply(&img, &with_mode(EdgeStretchMode::Diagonal)).to_rgb8();
        assert_eq!(out.dimensions(), (301, 201));
        assert_eq!(out.get_pixel(150, 100), img.to_rgb8().get_pixel(150, 100));
        // With auto crop, no corner stays black.
        assert_ne!(out.get_pixel(0, 0).0, [0, 0, 0]);
        assert_ne!(out.get_pixel(300, 200).0, [0, 0, 0]);
        let out = apply(&img, &tilted()).to_rgb8();
        assert_ne!(out.get_pixel(0, 0).0, [0, 0, 0]);
        assert_ne!(out.get_pixel(300, 0).0, [0, 0, 0]);
    }

    /// A synthetic picture of a vertical grid taken with a tilted camera is restored: after
    /// the correction the grid lines are vertical again (within 1 px).
    #[test]
    fn restores_a_synthetically_tilted_image() {
        let (w, h) = (600u32, 400u32);
        let tilt = PerspectiveSettings {
            vertical: 25.0,
            ..Default::default()
        };
        // Auto crop on: the top corners of the upright image have no source otherwise.
        let base = Settings::default();
        // Render the tilted photo: inverse of the correction = forward camera tilt.
        let half = 0.5 * (w as f64).hypot(h as f64);
        let focal = base.focal();
        let fwd = tilt.forward(focal);
        let mut photo = image::GrayImage::new(w, h);
        for (x, y, p) in photo.enumerate_pixels_mut() {
            let nx = (x as f64 + 0.5 - w as f64 / 2.0) / half;
            let ny = (y as f64 + 0.5 - h as f64 / 2.0) / half;
            // World point seen at this pixel: the corrected (upright) image position.
            if let Some((ux, _)) = perspective::apply(&fwd, nx, ny) {
                let px = ux * half + w as f64 / 2.0;
                // Vertical stripes every 50 px in the upright image.
                let v = ((px / 50.0).fract() < 0.5) as u8 * 255;
                *p = image::Luma([v]);
            }
        }
        let corrected = apply(
            &DynamicImage::ImageLuma8(photo),
            &Settings {
                perspective: tilt,
                ..base
            },
        )
        .to_luma8();
        // Find the first black→white edge in the top and bottom rows near the middle.
        let edge = |row: u32| {
            (250..350)
                .find(|&x| {
                    corrected.get_pixel(x, row)[0] < 128
                        && corrected.get_pixel(x + 1, row)[0] >= 128
                })
                .unwrap() as i64
        };
        assert!(
            (edge(20) - edge(380)).abs() <= 1,
            "{} vs {}",
            edge(20),
            edge(380)
        );
    }

    #[test]
    fn faces_are_corrected_in_photo_coordinates_and_keep_the_border() {
        let s = Settings {
            center_bloat: CenterBloatSettings {
                enabled: true,
                faces: vec![center_bloat::Face {
                    cx: 0.0,
                    cy: 0.0,
                    rx: 0.2,
                    ry: 0.25,
                    angle: 0.0,
                }],
                ..Default::default()
            },
            ..Default::default()
        };
        let m = Mapping::new(&s, 4000, 3000);
        assert!(m.active);
        // Nothing outside the face moves, so no zoom is needed.
        assert_eq!(m.scale, 1.0);
        assert_eq!(m.source_of(0.5, 0.4), Some((0.5, 0.4)));
        // Inside, the output point comes from further out (the center was shrunk).
        let (sx, _) = m.source_of(0.1, 0.0).unwrap();
        assert!(sx > 0.1);
    }

    #[test]
    fn settings_json_shape() {
        let json = r#"{"focalLength35mm":13,"autoCrop":false,
            "edgeStretch":{"mode":"diagonal","horizontal":100,"vertical":0,"diagonal":150},
            "perspective":{"vertical":10,"horizontal":0,"rotation":-1.5,"aspect":0},
            "centerBloat":{"enabled":false,"strength":100,"distanceCm":null,"faces":[]}}"#;
        let s: Settings = serde_json::from_str(json).unwrap();
        assert_eq!(s.focal_length_35mm, 13.0);
        assert_eq!(s.perspective.rotation, -1.5);
    }
}
