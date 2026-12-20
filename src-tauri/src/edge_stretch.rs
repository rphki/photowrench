//! Edge Stretch Correction, modeled on the volume deformation tool of DxO ViewPoint.
//!
//! Wide-angle shots (rectilinear projection, `r = f·tan θ`) stretch objects at the edges of the
//! image: heads become eggs, spheres become ellipses. The correction maps the photo onto a
//! projection that preserves shapes better. Like DxO, there are two kinds:
//!
//! * **Horizontal/Vertical** (cylindrical): works along the horizontal axis only, vertical
//!   lines stay straight. Meant for group photos where the people at the left and right edges
//!   are distorted. Sliders *Horizontal* (0–200, default 100) and *Vertical*
//!   (0–100, default 0).
//! * **Diagonal** (spherical/radial): works in all directions from the image center, meant
//!   for subjects stretched towards the corners. Slider *Intensity* (0–200, default 150).
//!
//! The strength depends on the focal length, taken from the EXIF data (35 mm equivalent).
//!
//! ## Projection family
//!
//! Both modes use the same family of mappings from an angle `φ` to an image coordinate:
//! `g_k(φ) = tan(kφ)/k` for `k > 0`, `φ` for `k = 0`, `sin(cφ)/c` with `c = −k` for `k < 0`.
//! `k = 1` is rectilinear (no correction), `k = ½` stereographic (conformal),
//! `k = 0` equidistant (cylindrical), `k = −½` equal-area, `k = −1` orthographic.
//!
//! The same formulas are in the GPU preview shader (`src/lib/edgeStretchShader.ts`).
//! Any change here must be made in the shader as well.

use image::{DynamicImage, ImageBuffer, Pixel};
use serde::{Deserialize, Serialize};

/// Diagonal of the 35 mm film format (36 × 24 mm) in mm.
pub const FULL_FRAME_DIAGONAL_MM: f64 = 43.266_615;
/// Focal length when the photo has no EXIF value: main camera of current smartphones.
pub const DEFAULT_FOCAL_LENGTH_35MM: f64 = 26.0;

#[derive(Serialize, Deserialize, Clone, Copy, Debug, PartialEq, Eq, Default)]
#[serde(rename_all = "kebab-case")]
pub enum EdgeStretchMode {
    #[default]
    Off,
    HorizontalVertical,
    Diagonal,
}

/// Settings, comparable to the volume deformation palette of DxO ViewPoint.
#[derive(Serialize, Deserialize, Clone, Copy, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct EdgeStretchSettings {
    pub mode: EdgeStretchMode,
    /// 0–200. 100 preserves the proportions at the edge, less stretches towards the edge,
    /// more squeezes towards the center.
    pub horizontal: f64,
    /// 0–100. Squeezes the content at the left and right edges vertically.
    pub vertical: f64,
    /// 0–200. Strength of the diagonal correction.
    pub diagonal: f64,
    /// Focal length as 35 mm equivalent in mm.
    pub focal_length_35mm: f64,
    /// Enlarge the image just enough that no empty borders remain.
    pub auto_crop: bool,
}

impl Default for EdgeStretchSettings {
    fn default() -> Self {
        Self {
            mode: EdgeStretchMode::Off,
            horizontal: 100.0,
            vertical: 0.0,
            diagonal: 150.0,
            focal_length_35mm: DEFAULT_FOCAL_LENGTH_35MM,
            auto_crop: true,
        }
    }
}

/// Constants derived from the settings, used by both CPU and GPU.
///
/// Coordinates are normalised to half the image diagonal and relative to the image center,
/// which makes the mapping independent of the resolution.
#[derive(Serialize, Clone, Copy, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Mapping {
    /// 0 = off, 1 = horizontal/vertical, 2 = diagonal.
    pub mode: u32,
    /// Parameter of the projection family.
    pub k: f64,
    /// Exponent of the vertical squeeze (mode 1 only).
    pub q: f64,
    /// Focal length in units of half the image diagonal.
    pub focal: f64,
    /// Zoom of the result: < 1 enlarges to crop away empty borders.
    pub scale: f64,
    /// Half image width and height in normalised coordinates (`half_w² + half_h² = 1`).
    pub half_w: f64,
    pub half_h: f64,
}

impl Mapping {
    pub fn new(settings: &EdgeStretchSettings, width: u32, height: u32) -> Self {
        let diag = (width as f64).hypot(height as f64).max(1.0);
        let half_w = width as f64 / diag;
        let half_h = height as f64 / diag;
        let focal = 2.0 * settings.focal_length_35mm.clamp(8.0, 300.0) / FULL_FRAME_DIAGONAL_MM;

        let (mode, k, q) = match settings.mode {
            EdgeStretchMode::Off => (0, 1.0, 0.0),
            EdgeStretchMode::HorizontalVertical => {
                let q = (settings.vertical / 100.0).clamp(0.0, 1.0);
                // Without vertical squeeze, k = ½ (stereographic) is nearly conformal;
                // with full vertical squeeze it is k = 0 (cylindrical, exactly conformal
                // on the horizon). Horizontal = 100 hits that point in both cases.
                let h = (settings.horizontal / 100.0).clamp(0.0, 2.0);
                (1, (1.0 - h * (0.5 + 0.5 * q)).clamp(-1.0, 1.0), q)
            }
            EdgeStretchMode::Diagonal => {
                // Intensity 150 (DxO default) = stereographic, 0 = no correction.
                let i = settings.diagonal.clamp(0.0, 200.0);
                (2, 1.0 - i / 300.0, 0.0)
            }
        };

        let mut mapping = Mapping {
            mode,
            k,
            q,
            focal,
            scale: 1.0,
            half_w,
            half_h,
        };
        if mode != 0 && settings.auto_crop {
            mapping.scale = mapping.fill_scale();
        }
        mapping
    }

    /// Maps a point of the result to its point in the original (both normalised).
    /// `None` if the point lies outside the projection.
    pub fn source_of(&self, x: f64, y: f64) -> Option<(f64, f64)> {
        let s = self.scale / self.focal;
        let (ax, ay) = (x * s, y * s);
        let (sx, sy) = match self.mode {
            1 => {
                let phi = inverse_projection(self.k, ax)?;
                (phi.tan(), ay / phi.cos().powf(self.q))
            }
            2 => {
                let rho = ax.hypot(ay);
                if rho < 1e-12 {
                    (ax, ay)
                } else {
                    let r = inverse_projection(self.k, rho)?.tan();
                    (ax / rho * r, ay / rho * r)
                }
            }
            _ => (ax, ay),
        };
        Some((sx * self.focal, sy * self.focal))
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
        let mut probe = *self;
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

/// Inverse of `g_k`: image coordinate → angle. `None` outside the domain
/// or when the angle reaches 90° (the rectilinear original has no point there).
fn inverse_projection(k: f64, t: f64) -> Option<f64> {
    let phi = if k > 1e-6 {
        (k * t).atan() / k
    } else if k < -1e-6 {
        let c = -k;
        let st = c * t;
        if st.abs() > 1.0 {
            return None;
        }
        st.asin() / c
    } else {
        t
    };
    (phi.abs() < std::f64::consts::FRAC_PI_2 - 1e-6).then_some(phi)
}

/// Applies the correction at full resolution. Pixels without a source become black.
pub fn apply(img: &DynamicImage, settings: &EdgeStretchSettings) -> DynamicImage {
    let mapping = Mapping::new(settings, img.width(), img.height());
    if mapping.mode == 0 {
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

    use rayon::prelude::*;
    out.par_chunks_mut(row_len)
        .enumerate()
        .for_each(|(row, dst)| {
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

    fn settings(mode: EdgeStretchMode) -> EdgeStretchSettings {
        EdgeStretchSettings {
            mode,
            ..Default::default()
        }
    }

    #[test]
    fn off_is_identity() {
        let m = Mapping::new(&settings(EdgeStretchMode::Off), 4032, 3024);
        assert_eq!(m.source_of(0.3, -0.2), Some((0.3, -0.2)));
        assert_eq!(m.scale, 1.0);
    }

    #[test]
    fn zero_strength_is_identity() {
        let s = EdgeStretchSettings {
            horizontal: 0.0,
            ..settings(EdgeStretchMode::HorizontalVertical)
        };
        let m = Mapping::new(&s, 4032, 3024);
        let (x, y) = m.source_of(0.7, 0.5).unwrap();
        assert!((x - 0.7).abs() < 1e-9 && (y - 0.5).abs() < 1e-9);
        assert_eq!(m.scale, 1.0);

        let s = EdgeStretchSettings {
            diagonal: 0.0,
            ..settings(EdgeStretchMode::Diagonal)
        };
        let (x, y) = Mapping::new(&s, 4032, 3024).source_of(0.7, 0.5).unwrap();
        assert!((x - 0.7).abs() < 1e-9 && (y - 0.5).abs() < 1e-9);
    }

    #[test]
    fn centre_stays_fixed_and_edges_are_compressed() {
        for mode in [
            EdgeStretchMode::HorizontalVertical,
            EdgeStretchMode::Diagonal,
        ] {
            let s = EdgeStretchSettings {
                auto_crop: false,
                ..settings(mode)
            };
            let m = Mapping::new(&s, 4032, 3024);
            assert_eq!(m.source_of(0.0, 0.0), Some((0.0, 0.0)));
            // A point at the edge of the result comes from further out in the original.
            let (sx, _) = m.source_of(0.6, 0.0).unwrap();
            assert!(sx > 0.6, "{mode:?}: {sx}");
        }
    }

    #[test]
    fn horizontal_vertical_keeps_vertical_lines_straight() {
        let s = EdgeStretchSettings {
            vertical: 60.0,
            ..settings(EdgeStretchMode::HorizontalVertical)
        };
        let m = Mapping::new(&s, 4032, 3024);
        let (x1, _) = m.source_of(0.5, -0.4).unwrap();
        let (x2, _) = m.source_of(0.5, 0.4).unwrap();
        assert!((x1 - x2).abs() < 1e-12);
    }

    #[test]
    fn auto_crop_fills_the_frame() {
        for mode in [
            EdgeStretchMode::HorizontalVertical,
            EdgeStretchMode::Diagonal,
        ] {
            let s = EdgeStretchSettings {
                vertical: 100.0,
                horizontal: 200.0,
                diagonal: 200.0,
                ..settings(mode)
            };
            let m = Mapping::new(&s, 4032, 3024);
            assert!(m.scale < 1.0);
            for (x, y) in [
                (m.half_w, m.half_h),
                (-m.half_w, m.half_h),
                (m.half_w, 0.0),
                (0.0, -m.half_h),
            ] {
                let (sx, sy) = m.source_of(x, y).unwrap();
                assert!(sx.abs() <= m.half_w + 1e-6 && sy.abs() <= m.half_h + 1e-6);
            }
        }
    }

    #[test]
    fn mapping_is_resolution_independent() {
        let s = settings(EdgeStretchMode::Diagonal);
        let a = Mapping::new(&s, 4032, 3024);
        let b = Mapping::new(&s, 2048, 1536);
        assert!((a.scale - b.scale).abs() < 1e-9);
    }

    #[test]
    fn horizontal_100_without_vertical_roughly_keeps_proportions() {
        // A small square at the edge should be roughly square after the correction.
        let s = EdgeStretchSettings {
            auto_crop: false,
            ..settings(EdgeStretchMode::HorizontalVertical)
        };
        let m = Mapping::new(&s, 4032, 3024);
        // How does the correction affect an object at x = 0.8 in the original?
        // Rectilinear, it is stretched there by 1/cos²φ horizontally and 1/cosφ vertically.
        let f = m.focal;
        let phi = (0.8_f64 / f).atan();
        let src_aspect = phi.cos(); // height/width in the original
        // Derivatives of the inverse mapping at the corresponding point of the result.
        let mut x = 0.8;
        for _ in 0..60 {
            let (sx, _) = m.source_of(x, 0.0).unwrap();
            x -= (sx - 0.8) * 0.5;
        }
        let d = 1e-5;
        let dsx =
            (m.source_of(x + d, 0.0).unwrap().0 - m.source_of(x - d, 0.0).unwrap().0) / (2.0 * d);
        let dsy = (m.source_of(x, d).unwrap().1 - m.source_of(x, -d).unwrap().1) / (2.0 * d);
        let aspect = src_aspect * dsx / dsy;
        assert!((aspect - 1.0).abs() < 0.15, "aspect {aspect}");
    }

    #[test]
    fn apply_keeps_size_and_centre_pixel() {
        let mut img = image::RgbImage::new(301, 201);
        for (x, y, p) in img.enumerate_pixels_mut() {
            *p = image::Rgb([(x % 256) as u8, (y % 256) as u8, 128]);
        }
        let img = DynamicImage::ImageRgb8(img);
        let out = apply(&img, &settings(EdgeStretchMode::Diagonal)).to_rgb8();
        assert_eq!(out.dimensions(), (301, 201));
        assert_eq!(out.get_pixel(150, 100), img.to_rgb8().get_pixel(150, 100));
        // With auto crop, no corner stays black.
        assert_ne!(out.get_pixel(0, 0).0, [0, 0, 0]);
        assert_ne!(out.get_pixel(300, 200).0, [0, 0, 0]);
    }

    #[test]
    fn settings_use_camel_case_and_kebab_mode() {
        let json = r#"{"mode":"horizontal-vertical","horizontal":120,"vertical":30,"diagonal":150,"focalLength35mm":13,"autoCrop":false}"#;
        let s: EdgeStretchSettings = serde_json::from_str(json).unwrap();
        assert_eq!(s.mode, EdgeStretchMode::HorizontalVertical);
        assert_eq!(s.focal_length_35mm, 13.0);
        assert!(!s.auto_crop);
    }
}
