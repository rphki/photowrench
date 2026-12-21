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
//! This module only holds the edge stretch step. [`crate::correction`] chains it with the other
//! corrections, adds the auto crop and warps the image. The same formulas are in the GPU preview
//! shader (`src/lib/correctionShader.ts`). Any change here must be made in the shader as well.

use serde::{Deserialize, Serialize};

#[derive(Serialize, Deserialize, Clone, Copy, Debug, PartialEq, Eq, Default)]
#[serde(rename_all = "kebab-case")]
pub enum EdgeStretchMode {
    #[default]
    Off,
    HorizontalVertical,
    Diagonal,
}

/// Settings, comparable to the volume deformation palette of DxO ViewPoint.
/// Focal length and auto crop are shared by all corrections ([`crate::correction::Settings`]).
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
}

impl Default for EdgeStretchSettings {
    fn default() -> Self {
        Self {
            mode: EdgeStretchMode::Off,
            horizontal: 100.0,
            vertical: 0.0,
            diagonal: 150.0,
        }
    }
}

/// Constants of the edge stretch step, used by both CPU and GPU.
#[derive(Serialize, Clone, Copy, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct EdgeMapping {
    /// 0 = off, 1 = horizontal/vertical, 2 = diagonal.
    pub mode: u32,
    /// Parameter of the projection family.
    pub k: f64,
    /// Exponent of the vertical squeeze (mode 1 only).
    pub q: f64,
}

impl EdgeMapping {
    pub fn new(settings: &EdgeStretchSettings) -> Self {
        match settings.mode {
            EdgeStretchMode::Off => Self::OFF,
            EdgeStretchMode::HorizontalVertical => {
                let q = (settings.vertical / 100.0).clamp(0.0, 1.0);
                // Without vertical squeeze, k = ½ (stereographic) is nearly conformal;
                // with full vertical squeeze it is k = 0 (cylindrical, exactly conformal
                // on the horizon). Horizontal = 100 hits that point in both cases.
                let h = (settings.horizontal / 100.0).clamp(0.0, 2.0);
                Self {
                    mode: 1,
                    k: (1.0 - h * (0.5 + 0.5 * q)).clamp(-1.0, 1.0),
                    q,
                }
            }
            EdgeStretchMode::Diagonal => {
                // Intensity 150 (DxO default) = stereographic, 0 = no correction.
                let i = settings.diagonal.clamp(0.0, 200.0);
                Self {
                    mode: 2,
                    k: 1.0 - i / 300.0,
                    q: 0.0,
                }
            }
        }
    }

    pub const OFF: Self = Self {
        mode: 0,
        k: 1.0,
        q: 0.0,
    };

    /// Maps a point of the corrected image to the rectilinear image it came from. Coordinates
    /// are normalised to half the image diagonal, `focal` is in the same unit.
    /// `None` if the point lies outside the projection.
    pub fn source_of(&self, focal: f64, x: f64, y: f64) -> Option<(f64, f64)> {
        let (ax, ay) = (x / focal, y / focal);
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
            _ => return Some((x, y)),
        };
        Some((sx * focal, sy * focal))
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

#[cfg(test)]
mod tests {
    use super::*;

    fn edge(mode: EdgeStretchMode) -> EdgeMapping {
        EdgeMapping::new(&EdgeStretchSettings {
            mode,
            ..Default::default()
        })
    }

    const F: f64 = 1.2;

    #[test]
    fn off_is_identity() {
        assert_eq!(
            edge(EdgeStretchMode::Off).source_of(F, 0.3, -0.2),
            Some((0.3, -0.2))
        );
    }

    #[test]
    fn zero_strength_is_identity() {
        for s in [
            EdgeStretchSettings {
                mode: EdgeStretchMode::HorizontalVertical,
                horizontal: 0.0,
                ..Default::default()
            },
            EdgeStretchSettings {
                mode: EdgeStretchMode::Diagonal,
                diagonal: 0.0,
                ..Default::default()
            },
        ] {
            let (x, y) = EdgeMapping::new(&s).source_of(F, 0.7, 0.5).unwrap();
            assert!((x - 0.7).abs() < 1e-9 && (y - 0.5).abs() < 1e-9);
        }
    }

    #[test]
    fn centre_stays_fixed_and_edges_are_compressed() {
        for mode in [
            EdgeStretchMode::HorizontalVertical,
            EdgeStretchMode::Diagonal,
        ] {
            let m = edge(mode);
            assert_eq!(m.source_of(F, 0.0, 0.0), Some((0.0, 0.0)));
            // A point at the edge of the result comes from further out in the original.
            let (sx, _) = m.source_of(F, 0.6, 0.0).unwrap();
            assert!(sx > 0.6, "{mode:?}: {sx}");
        }
    }

    #[test]
    fn horizontal_vertical_keeps_vertical_lines_straight() {
        let m = EdgeMapping::new(&EdgeStretchSettings {
            mode: EdgeStretchMode::HorizontalVertical,
            vertical: 60.0,
            ..Default::default()
        });
        let (x1, _) = m.source_of(F, 0.5, -0.4).unwrap();
        let (x2, _) = m.source_of(F, 0.5, 0.4).unwrap();
        assert!((x1 - x2).abs() < 1e-12);
    }

    #[test]
    fn horizontal_100_without_vertical_roughly_keeps_proportions() {
        // A small square at the edge should be roughly square after the correction.
        let m = edge(EdgeStretchMode::HorizontalVertical);
        let f = 2.0 * 26.0 / crate::correction::FULL_FRAME_DIAGONAL_MM;
        // Rectilinear, an object at x = 0.8 is stretched by 1/cos²φ horizontally and 1/cosφ
        // vertically.
        let phi = (0.8_f64 / f).atan();
        let src_aspect = phi.cos(); // height/width in the original
        let mut x = 0.8;
        for _ in 0..60 {
            let (sx, _) = m.source_of(f, x, 0.0).unwrap();
            x -= (sx - 0.8) * 0.5;
        }
        let d = 1e-5;
        let at = |x: f64, y: f64| m.source_of(f, x, y).unwrap();
        let dsx = (at(x + d, 0.0).0 - at(x - d, 0.0).0) / (2.0 * d);
        let dsy = (at(x, d).1 - at(x, -d).1) / (2.0 * d);
        let aspect = src_aspect * dsx / dsy;
        assert!((aspect - 1.0).abs() < 0.15, "aspect {aspect}");
    }

    #[test]
    fn settings_use_camel_case_and_kebab_mode() {
        let json =
            r#"{"mode":"horizontal-vertical","horizontal":120,"vertical":30,"diagonal":150}"#;
        let s: EdgeStretchSettings = serde_json::from_str(json).unwrap();
        assert_eq!(s.mode, EdgeStretchMode::HorizontalVertical);
        assert_eq!(s.horizontal, 120.0);
    }
}
