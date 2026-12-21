//! Center Bloat Correction: flattens faces that a close wide-angle camera (selfie at arm's length)
//! makes look bulged in the middle.
//!
//! ## Model
//!
//! A face is an ellipse in the photo (its outline) with a paraboloid in front of it: a point at
//! normalised radius `ρ` inside the ellipse (0 = center, 1 = outline) is closer to the camera
//! than the outline by `z(ρ) = Z·(1 − ρ²)`, with the face depth `Z` = [`FACE_DEPTH_CM`].
//! A camera at distance `d` from the outline magnifies such a point by `d / (d − z)` compared with
//! the outline. The correction scales every point radially towards the face center by
//!
//! `s(ρ) = (1 − k·(1 − ρ²))^e`,  `k = Z / d`,  `e = strength / 100`,
//!
//! so the outline (`s = 1`) and everything outside the ellipse stay where they are, and the center
//! shrinks most: the face looks as if photographed from far away. (A paraboloid instead of a half
//! ellipsoid keeps the slope finite at the outline, so there is no visible ring.)
//!
//! The camera distance is estimated from the face size: `d = f · W / (2·rx)` with the average
//! face width `W` = [`FACE_WIDTH_CM`], `f` the focal length and `rx` the half width of the
//! ellipse (both in units of half the image diagonal). The user can set it instead.
//!
//! The warp works in the coordinates of the original photo (it is the first step of the forward
//! chain, see [`crate::correction`]), so face ellipses never need to be transformed. For the
//! inverse, `ρ_src` is solved from `ρ_out = ρ_src · s(ρ_src)` with Newton steps (monotonic on
//! `[ρ_out, 1]`). The GPU shader (`src/lib/correctionShader.ts`) does the same.

use serde::{Deserialize, Serialize};

/// Depth of a face from the outline (cheeks, jaw) to the tip of the nose.
pub const FACE_DEPTH_CM: f64 = 9.0;
/// Average face width between the cheeks, used to estimate the camera distance.
pub const FACE_WIDTH_CM: f64 = 14.0;
/// Range of the distance setting.
pub const MIN_DISTANCE_CM: f64 = 20.0;
pub const MAX_DISTANCE_CM: f64 = 100.0;
/// Faces per image (the shader has a fixed number of slots).
pub const MAX_FACES: usize = 8;
/// Newton steps of the inverse (the shader uses the same number).
const NEWTON_STEPS: usize = 6;

/// A face ellipse in normalised coordinates (half image diagonal, relative to the center).
#[derive(Serialize, Deserialize, Clone, Copy, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Face {
    pub cx: f64,
    pub cy: f64,
    /// Half width and half height of the ellipse before the rotation.
    pub rx: f64,
    pub ry: f64,
    /// Rotation in degrees, clockwise.
    pub angle: f64,
}

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct CenterBloatSettings {
    pub enabled: bool,
    /// 0–200, default 25. 100 is the full correction for the estimated distance, which looks too
    /// strong in practice.
    pub strength: f64,
    /// Camera distance in cm (20–100); `None` = estimated per face.
    pub distance_cm: Option<f64>,
    pub faces: Vec<Face>,
}

impl Default for CenterBloatSettings {
    fn default() -> Self {
        Self {
            enabled: false,
            strength: 25.0,
            distance_cm: None,
            faces: Vec::new(),
        }
    }
}

impl CenterBloatSettings {
    pub fn is_active(&self) -> bool {
        self.enabled && self.strength > 0.0 && !self.faces.is_empty()
    }
}

/// Constants of one face for CPU and GPU.
#[derive(Serialize, Clone, Copy, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct FaceMapping {
    pub cx: f64,
    pub cy: f64,
    pub rx: f64,
    pub ry: f64,
    /// cos and sin of the rotation.
    pub cos: f64,
    pub sin: f64,
    /// `Z / d`.
    pub k: f64,
    /// Exponent `strength / 100`.
    pub e: f64,
    /// Camera distance used, in cm (shown in the UI when it is estimated).
    pub distance_cm: f64,
}

/// Camera distance estimated from the face width.
pub fn estimate_distance_cm(face: &Face, focal: f64) -> f64 {
    (focal * FACE_WIDTH_CM / (2.0 * face.rx.max(1e-6))).clamp(MIN_DISTANCE_CM, 1000.0)
}

impl FaceMapping {
    pub fn new(face: &Face, settings: &CenterBloatSettings, focal: f64) -> Self {
        let distance_cm = match settings.distance_cm {
            Some(d) => d.clamp(MIN_DISTANCE_CM, MAX_DISTANCE_CM),
            None => estimate_distance_cm(face, focal),
        };
        let (sin, cos) = face.angle.to_radians().sin_cos();
        Self {
            cx: face.cx,
            cy: face.cy,
            rx: face.rx.max(1e-6),
            ry: face.ry.max(1e-6),
            cos,
            sin,
            k: (FACE_DEPTH_CM / distance_cm).min(0.9),
            e: settings.strength.clamp(0.0, 200.0) / 100.0,
            distance_cm,
        }
    }

    /// Ellipse-local coordinates (unit circle = outline).
    fn local(&self, x: f64, y: f64) -> (f64, f64) {
        let (dx, dy) = (x - self.cx, y - self.cy);
        // Rotate back by the ellipse angle (clockwise in y-down coordinates).
        let u = dx * self.cos + dy * self.sin;
        let v = -dx * self.sin + dy * self.cos;
        (u / self.rx, v / self.ry)
    }

    fn global(&self, u: f64, v: f64) -> (f64, f64) {
        let (u, v) = (u * self.rx, v * self.ry);
        (
            self.cx + u * self.cos - v * self.sin,
            self.cy + u * self.sin + v * self.cos,
        )
    }

    fn scale(&self, rho: f64) -> f64 {
        (1.0 - self.k * (1.0 - rho * rho)).powf(self.e)
    }

    /// Forward warp (photo → corrected), for tests and the UI.
    pub fn forward(&self, x: f64, y: f64) -> (f64, f64) {
        let (u, v) = self.local(x, y);
        let rho = u.hypot(v);
        if rho >= 1.0 {
            return (x, y);
        }
        let s = self.scale(rho);
        self.global(u * s, v * s)
    }

    /// Inverse warp (corrected → photo).
    pub fn source_of(&self, x: f64, y: f64) -> (f64, f64) {
        let (u, v) = self.local(x, y);
        let rho_out = u.hypot(v);
        if rho_out >= 1.0 {
            return (x, y);
        }
        // Solve rho · s(rho) = rho_out on [rho_out, 1].
        let mut rho = rho_out;
        for _ in 0..NEWTON_STEPS {
            let base = 1.0 - self.k * (1.0 - rho * rho);
            let s = base.powf(self.e);
            let ds = self.e * base.powf(self.e - 1.0) * 2.0 * self.k * rho;
            let f = rho * s - rho_out;
            rho = (rho - f / (s + rho * ds)).clamp(rho_out, 1.0);
        }
        if rho_out < 1e-12 {
            return (self.cx, self.cy);
        }
        let f = rho / rho_out;
        self.global(u * f, v * f)
    }
}

/// Mappings of all faces, empty when the correction is off.
pub fn mappings(settings: &CenterBloatSettings, focal: f64) -> Vec<FaceMapping> {
    if !settings.is_active() {
        return Vec::new();
    }
    settings
        .faces
        .iter()
        .take(MAX_FACES)
        .map(|f| FaceMapping::new(f, settings, focal))
        .collect()
}

/// Applies the inverse of all face warps. Faces should not overlap; where they do, the first
/// face that contains the point wins.
pub fn source_of(faces: &[FaceMapping], x: f64, y: f64) -> (f64, f64) {
    for face in faces {
        let (u, v) = face.local(x, y);
        if u.hypot(v) < 1.0 {
            return face.source_of(x, y);
        }
    }
    (x, y)
}

/// Detects faces in a grayscale image (row-major, one byte per pixel) and returns ellipses in
/// normalised coordinates. Works best on an image of about 1000–2000 px.
pub fn detect_faces(gray: &[u8], width: u32, height: u32) -> Vec<Face> {
    static MODEL: &[u8] = include_bytes!("../models/seeta_fd_frontal_v1.0.bin");
    if width < 20 || height < 20 || gray.len() < (width * height) as usize {
        return Vec::new();
    }
    let Ok(model) = rustface::read_model(std::io::Cursor::new(MODEL)) else {
        return Vec::new();
    };
    let mut detector = rustface::create_detector_with_model(model);
    let short = width.min(height);
    detector.set_min_face_size((short / 12).max(20));
    detector.set_score_thresh(2.0);
    detector.set_pyramid_scale_factor(0.8);
    detector.set_slide_window_step(4, 4);
    let image = rustface::ImageData::new(gray, width, height);
    let half = 0.5 * (width as f64).hypot(height as f64);
    let (cx, cy) = (0.5 * width as f64, 0.5 * height as f64);
    let mut faces: Vec<(f64, Face)> = detector
        .detect(&image)
        .into_iter()
        .map(|info| {
            let b = info.bbox();
            let (w, h) = (b.width() as f64, b.height() as f64);
            // The box covers brows to mouth; the outline is a bit wider and reaches from the
            // forehead to the chin.
            let face = Face {
                cx: (b.x() as f64 + 0.5 * w - cx) / half,
                cy: (b.y() as f64 + 0.5 * h - cy) / half,
                rx: 0.55 * w / half,
                ry: 0.72 * h / half,
                angle: 0.0,
            };
            (info.score(), face)
        })
        .collect();
    faces.sort_by(|a, b| b.0.total_cmp(&a.0));
    faces.into_iter().take(MAX_FACES).map(|(_, f)| f).collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    fn face() -> Face {
        Face {
            cx: 0.1,
            cy: -0.05,
            rx: 0.2,
            ry: 0.27,
            angle: 12.0,
        }
    }

    fn settings(strength: f64, distance_cm: Option<f64>) -> CenterBloatSettings {
        CenterBloatSettings {
            enabled: true,
            strength,
            distance_cm,
            faces: vec![face()],
        }
    }

    const F: f64 = 2.0 * 24.0 / 43.266_615;

    #[test]
    fn off_or_zero_strength_is_identity() {
        let mut s = settings(100.0, None);
        s.enabled = false;
        assert!(mappings(&s, F).is_empty());
        assert!(mappings(&settings(0.0, None), F).is_empty());
    }

    #[test]
    fn inverse_undoes_forward() {
        let m = FaceMapping::new(&face(), &settings(150.0, Some(30.0)), F);
        for (x, y) in [(0.1, -0.05), (0.15, 0.0), (0.0, -0.2), (0.25, 0.1)] {
            let (fx, fy) = m.forward(x, y);
            let (sx, sy) = m.source_of(fx, fy);
            assert!((sx - x).abs() < 1e-9 && (sy - y).abs() < 1e-9, "{x},{y}");
        }
    }

    #[test]
    fn outline_and_outside_stay_and_center_shrinks() {
        let m = FaceMapping::new(&face(), &settings(100.0, Some(35.0)), F);
        // On the outline (rotated ellipse) and outside: unchanged.
        let (ox, oy) = m.global(1.0, 0.0);
        let (fx, fy) = m.forward(ox, oy);
        assert!((fx - ox).abs() < 1e-12 && (fy - oy).abs() < 1e-12);
        assert_eq!(m.forward(0.6, 0.4), (0.6, 0.4));
        // A point halfway to the outline moves towards the center.
        let (hx, hy) = m.global(0.5, 0.0);
        let (fx, fy) = m.forward(hx, hy);
        let before = (hx - m.cx).hypot(hy - m.cy);
        let after = (fx - m.cx).hypot(fy - m.cy);
        assert!(after < before);
    }

    /// The acceptance test of the spec: points of a face (paraboloid) photographed from 35 cm,
    /// corrected at strength 100, land where a photo from 3 m (scaled to the same outline) shows
    /// them, within 2 % of the face width.
    #[test]
    fn maps_a_close_photo_onto_a_far_one() {
        let (d_near, d_far) = (35.0, 300.0);
        // Project a face point at lateral position r (cm from the face center, in the outline
        // plane) with depth z towards the camera; the outline radius R projects to 1.
        let r_outline = 7.0;
        let project = |r: f64, d: f64| {
            let z = FACE_DEPTH_CM * (1.0 - (r / r_outline).powi(2));
            (r / (d - z)) / (r_outline / d)
        };
        let unit = Face {
            cx: 0.0,
            cy: 0.0,
            rx: 1.0,
            ry: 1.0,
            angle: 0.0,
        };
        let s = CenterBloatSettings {
            enabled: true,
            strength: 100.0,
            distance_cm: Some(d_near),
            faces: vec![unit],
        };
        let m = FaceMapping::new(&unit, &s, F);
        let mut worst: f64 = 0.0;
        for i in 1..20 {
            let r = r_outline * i as f64 / 20.0;
            let near = project(r, d_near);
            let far = project(r, d_far);
            let corrected = m.forward(near, 0.0).0;
            worst = worst.max((corrected - far).abs() / 2.0);
        }
        assert!(worst < 0.02, "worst error {worst} of the face width");
    }

    #[test]
    fn distance_is_estimated_from_the_face_width() {
        // A face 14 cm wide at 40 cm fills 2·rx = f·14/40 of half diagonals.
        let rx = F * FACE_WIDTH_CM / 40.0 / 2.0;
        let f = Face { rx, ..face() };
        assert!((estimate_distance_cm(&f, F) - 40.0).abs() < 1e-9);
    }

    #[test]
    fn detects_nothing_in_a_flat_image() {
        assert!(detect_faces(&vec![128u8; 200 * 150], 200, 150).is_empty());
    }

    #[test]
    fn json_shape() {
        let json = r#"{"enabled":true,"strength":120,"distanceCm":null,
            "faces":[{"cx":0,"cy":0,"rx":0.2,"ry":0.3,"angle":5}]}"#;
        let s: CenterBloatSettings = serde_json::from_str(json).unwrap();
        assert_eq!(s.distance_cm, None);
        assert_eq!(s.faces[0].angle, 5.0);
    }
}
