//! Perspective correction: straightens converging lines by rotating a virtual camera, like
//! Upright in Lightroom or the perspective tool of DxO ViewPoint.
//!
//! ## Camera model
//!
//! Coordinates are normalised to half the image diagonal and relative to the image center
//! (x right, y down), `f` is the 35 mm equivalent focal length in the same unit. A pixel `(x, y)`
//! is the ray `(x, y, f)`. The correction turns every ray by a rotation `R` and projects it back,
//! which is the homography `H = K·R·K⁻¹` with `K = diag(f, f, 1)`. Because `R` is a real rotation,
//! proportions stay right (no squashed buildings) as long as the focal length is right; the
//! *Aspect* slider covers wrong EXIF values.
//!
//! `R = R_y(horizontal) · R_x(vertical) · R_z(rotation)`: the roll is undone first, then the
//! tilt, then the pan. The pan turns around the vertical axis, so it never bends vertical lines
//! that the tilt has straightened.
//!
//! ## Settings → angles
//!
//! * *Vertical* −100…100 → tilt ±40° (`0.4°` per step). Positive values correct a camera that was
//!   tilted up (buildings leaning back, verticals converging at the top).
//! * *Horizontal* −100…100 → pan ±40°. Positive values correct a camera that was turned to the
//!   right of a facade (horizontals converging on the right).
//! * *Rotation* −20…20 degrees, clockwise positive (turns the image content clockwise).
//! * *Aspect* −50…50: positive stretches vertically, negative horizontally; ±50 = factor 1.5
//!   between height and width, area preserving.
//!
//! ## Guide lines
//!
//! [`solve`] finds the slider values that make the user's guide lines exactly vertical or
//! horizontal (least squares, Levenberg–Marquardt). Rotation is solved as soon as there is a
//! line, *Vertical* only with two or more vertical lines, *Horizontal* only with two or more
//! horizontal lines. Unused sliders keep their values.
//!
//! The GPU preview gets the inverse homography as a matrix (`src/lib/correctionShader.ts`).

use serde::{Deserialize, Serialize};

/// Degrees of tilt or pan per slider step.
pub const DEGREES_PER_STEP: f64 = 0.4;
pub const TILT_RANGE: f64 = 100.0;
pub const ROTATION_RANGE: f64 = 20.0;
pub const ASPECT_RANGE: f64 = 50.0;
/// Height/width factor at the end of the aspect slider.
const ASPECT_MAX_FACTOR: f64 = 1.5;

#[derive(Serialize, Deserialize, Clone, Copy, Debug, PartialEq, Default)]
#[serde(rename_all = "camelCase")]
pub struct PerspectiveSettings {
    /// −100…100, tilt of the virtual camera.
    pub vertical: f64,
    /// −100…100, pan of the virtual camera.
    pub horizontal: f64,
    /// −20…20 degrees.
    pub rotation: f64,
    /// −50…50, stretch after the correction.
    pub aspect: f64,
}

impl PerspectiveSettings {
    pub fn is_identity(&self) -> bool {
        self.vertical == 0.0 && self.horizontal == 0.0 && self.rotation == 0.0 && self.aspect == 0.0
    }

    /// Scale factors (x, y) the aspect setting applies to the corrected image.
    pub fn aspect_factors(&self) -> (f64, f64) {
        let a = self.aspect.clamp(-ASPECT_RANGE, ASPECT_RANGE) / ASPECT_RANGE;
        let ratio = ASPECT_MAX_FACTOR.powf(a);
        (1.0 / ratio.sqrt(), ratio.sqrt())
    }

    /// The rotation `R` that turns original rays into corrected rays.
    fn rotation_matrix(&self) -> Mat3 {
        let tilt = (self.vertical.clamp(-TILT_RANGE, TILT_RANGE) * DEGREES_PER_STEP).to_radians();
        let pan = (self.horizontal.clamp(-TILT_RANGE, TILT_RANGE) * DEGREES_PER_STEP).to_radians();
        let roll = self
            .rotation
            .clamp(-ROTATION_RANGE, ROTATION_RANGE)
            .to_radians();
        // Signs chosen so that positive values mean what the module docs say (see the tests).
        mul(&mul(&rot_y(pan), &rot_x(tilt)), &rot_z(roll))
    }

    /// Homography original → corrected (`K·R·K⁻¹`), row-major.
    pub fn forward(&self, focal: f64) -> Mat3 {
        conjugate(&self.rotation_matrix(), focal)
    }

    /// Homography corrected → original (`K·Rᵀ·K⁻¹`), row-major.
    pub fn inverse(&self, focal: f64) -> Mat3 {
        conjugate(&transpose(&self.rotation_matrix()), focal)
    }
}

pub type Mat3 = [f64; 9];

pub const IDENTITY: Mat3 = [1.0, 0.0, 0.0, 0.0, 1.0, 0.0, 0.0, 0.0, 1.0];

/// Applies a homography to a point. `None` if the point lands behind the camera.
pub fn apply(m: &Mat3, x: f64, y: f64) -> Option<(f64, f64)> {
    let w = m[6] * x + m[7] * y + m[8];
    if w <= 1e-9 {
        return None;
    }
    Some((
        (m[0] * x + m[1] * y + m[2]) / w,
        (m[3] * x + m[4] * y + m[5]) / w,
    ))
}

fn mul(a: &Mat3, b: &Mat3) -> Mat3 {
    let mut out = [0.0; 9];
    for r in 0..3 {
        for c in 0..3 {
            out[r * 3 + c] = (0..3).map(|k| a[r * 3 + k] * b[k * 3 + c]).sum();
        }
    }
    out
}

fn transpose(a: &Mat3) -> Mat3 {
    [a[0], a[3], a[6], a[1], a[4], a[7], a[2], a[5], a[8]]
}

/// `K·R·K⁻¹` with `K = diag(f, f, 1)`.
fn conjugate(r: &Mat3, f: f64) -> Mat3 {
    [
        r[0],
        r[1],
        r[2] * f,
        r[3],
        r[4],
        r[5] * f,
        r[6] / f,
        r[7] / f,
        r[8],
    ]
}

fn rot_x(a: f64) -> Mat3 {
    let (s, c) = a.sin_cos();
    [1.0, 0.0, 0.0, 0.0, c, -s, 0.0, s, c]
}

fn rot_y(a: f64) -> Mat3 {
    let (s, c) = a.sin_cos();
    [c, 0.0, s, 0.0, 1.0, 0.0, -s, 0.0, c]
}

fn rot_z(a: f64) -> Mat3 {
    let (s, c) = a.sin_cos();
    [c, -s, 0.0, s, c, 0.0, 0.0, 0.0, 1.0]
}

#[derive(Serialize, Deserialize, Clone, Copy, Debug, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum LineKind {
    Vertical,
    Horizontal,
}

/// A guide line in pixel coordinates of the (EXIF-rotated) original.
#[derive(Serialize, Deserialize, Clone, Copy, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct GuideLine {
    pub kind: LineKind,
    pub x1: f64,
    pub y1: f64,
    pub x2: f64,
    pub y2: f64,
}

/// Computes *Vertical*, *Horizontal* and *Rotation* so the guide lines become vertical or
/// horizontal. `width`/`height` are the size of the image the lines were drawn on.
/// Returns `current` with the solved values (unchanged without lines).
pub fn solve(
    lines: &[GuideLine],
    width: u32,
    height: u32,
    focal: f64,
    current: PerspectiveSettings,
) -> PerspectiveSettings {
    let half = 0.5 * (width as f64).hypot(height as f64).max(1.0);
    let (cx, cy) = (0.5 * width as f64, 0.5 * height as f64);
    let norm = |x: f64, y: f64| ((x - cx) / half, (y - cy) / half);
    type Point = (f64, f64);
    let lines: Vec<(LineKind, Point, Point)> = lines
        .iter()
        .filter(|l| (l.x2 - l.x1).hypot(l.y2 - l.y1) > 1.0)
        .map(|l| (l.kind, norm(l.x1, l.y1), norm(l.x2, l.y2)))
        .collect();
    let verticals = lines.iter().filter(|l| l.0 == LineKind::Vertical).count();
    let horizontals = lines.len() - verticals;
    if lines.is_empty() {
        return current;
    }

    // Unknowns: [rotation, vertical, horizontal], only the active ones are changed.
    let active = [true, verticals >= 2, horizontals >= 2];
    let mut params = [current.rotation, current.vertical, current.horizontal];
    let settings_of = |p: &[f64; 3]| PerspectiveSettings {
        rotation: p[0],
        vertical: p[1],
        horizontal: p[2],
        aspect: current.aspect,
    };
    let residuals = |p: &[f64; 3]| -> Vec<f64> {
        let h = settings_of(p).forward(focal);
        lines
            .iter()
            .map(|&(kind, a, b)| {
                let (Some(qa), Some(qb)) = (apply(&h, a.0, a.1), apply(&h, b.0, b.1)) else {
                    return 1.0;
                };
                let (dx, dy) = (qb.0 - qa.0, qb.1 - qa.1);
                let len = dx.hypot(dy).max(1e-12);
                match kind {
                    LineKind::Vertical => dx / len,
                    LineKind::Horizontal => dy / len,
                }
            })
            .collect()
    };
    let cost = |r: &[f64]| r.iter().map(|v| v * v).sum::<f64>();

    let mut lambda = 1e-3;
    let mut r = residuals(&params);
    for _ in 0..100 {
        // Numeric Jacobian of the active parameters.
        let idx: Vec<usize> = (0..3).filter(|&i| active[i]).collect();
        let jac: Vec<Vec<f64>> = idx
            .iter()
            .map(|&i| {
                let d = 1e-4;
                let mut p1 = params;
                p1[i] += d;
                let mut p0 = params;
                p0[i] -= d;
                let (r1, r0) = (residuals(&p1), residuals(&p0));
                r1.iter()
                    .zip(&r0)
                    .map(|(a, b)| (a - b) / (2.0 * d))
                    .collect()
            })
            .collect();
        let n = idx.len();
        // Normal equations (JᵀJ + λ·diag) δ = −Jᵀr.
        let mut a = vec![vec![0.0; n]; n];
        let mut g = vec![0.0; n];
        for i in 0..n {
            for j in 0..n {
                a[i][j] = jac[i].iter().zip(&jac[j]).map(|(x, y)| x * y).sum();
            }
            g[i] = -jac[i].iter().zip(&r).map(|(x, y)| x * y).sum::<f64>();
        }
        let mut improved = false;
        for _ in 0..10 {
            let mut damped = a.clone();
            for (i, row) in damped.iter_mut().enumerate() {
                row[i] += lambda * (a[i][i] + 1e-9);
            }
            let Some(delta) = solve_linear(damped, g.clone()) else {
                lambda *= 10.0;
                continue;
            };
            let mut candidate = params;
            for (k, &i) in idx.iter().enumerate() {
                candidate[i] += delta[k];
            }
            candidate[0] = candidate[0].clamp(-ROTATION_RANGE, ROTATION_RANGE);
            candidate[1] = candidate[1].clamp(-TILT_RANGE, TILT_RANGE);
            candidate[2] = candidate[2].clamp(-TILT_RANGE, TILT_RANGE);
            let rc = residuals(&candidate);
            if cost(&rc) < cost(&r) {
                params = candidate;
                r = rc;
                lambda = (lambda * 0.3).max(1e-9);
                improved = true;
                break;
            }
            lambda *= 10.0;
        }
        if !improved || cost(&r) < 1e-20 {
            break;
        }
    }
    let round = |v: f64| (v * 100.0).round() / 100.0;
    PerspectiveSettings {
        rotation: round(params[0]),
        vertical: round(params[1]),
        horizontal: round(params[2]),
        aspect: current.aspect,
    }
}

/// Gaussian elimination with partial pivoting for the tiny normal equations.
fn solve_linear(mut a: Vec<Vec<f64>>, mut b: Vec<f64>) -> Option<Vec<f64>> {
    let n = b.len();
    for col in 0..n {
        let pivot = (col..n).max_by(|&i, &j| a[i][col].abs().total_cmp(&a[j][col].abs()))?;
        if a[pivot][col].abs() < 1e-15 {
            return None;
        }
        a.swap(col, pivot);
        b.swap(col, pivot);
        let pivot_row = a[col].clone();
        for row in col + 1..n {
            let f = a[row][col] / pivot_row[col];
            for (x, p) in a[row].iter_mut().zip(&pivot_row).skip(col) {
                *x -= f * p;
            }
            b[row] -= f * b[col];
        }
    }
    let mut x = vec![0.0; n];
    for row in (0..n).rev() {
        let s: f64 = (row + 1..n).map(|k| a[row][k] * x[k]).sum();
        x[row] = (b[row] - s) / a[row][row];
    }
    Some(x)
}

#[cfg(test)]
mod tests {
    use super::*;

    const F: f64 = 2.0 * 26.0 / 43.266_615;
    const W: u32 = 4000;
    const H: u32 = 3000;

    /// Projects a world point seen by a camera with the given orientation to pixel coordinates.
    /// `tilt` > 0 looks up, `pan` > 0 looks right, `roll` > 0 turns the camera clockwise.
    fn project(world: [f64; 3], tilt: f64, pan: f64, roll: f64) -> (f64, f64) {
        // World: x right, y down, z forward. Camera orientation = R_y(pan)·R_x(tilt)·R_z(roll)
        // (looking up = rotating the forward axis towards −y, which is what R_x(+tilt) does).
        let cam = mul(
            &mul(&rot_y(pan.to_radians()), &rot_x(tilt.to_radians())),
            &rot_z(roll.to_radians()),
        );
        let t = transpose(&cam);
        let d = [
            t[0] * world[0] + t[1] * world[1] + t[2] * world[2],
            t[3] * world[0] + t[4] * world[1] + t[5] * world[2],
            t[6] * world[0] + t[7] * world[1] + t[8] * world[2],
        ];
        let half = 0.5 * (W as f64).hypot(H as f64);
        let (x, y) = (F * d[0] / d[2], F * d[1] / d[2]);
        (x * half + W as f64 / 2.0, y * half + H as f64 / 2.0)
    }

    fn line(kind: LineKind, a: [f64; 3], b: [f64; 3], tilt: f64, pan: f64, roll: f64) -> GuideLine {
        let (x1, y1) = project(a, tilt, pan, roll);
        let (x2, y2) = project(b, tilt, pan, roll);
        GuideLine {
            kind,
            x1,
            y1,
            x2,
            y2,
        }
    }

    /// Angle error of the corrected lines in pixels over their length.
    fn max_error_px(lines: &[GuideLine], s: &PerspectiveSettings) -> f64 {
        let half = 0.5 * (W as f64).hypot(H as f64);
        let h = s.forward(F);
        lines
            .iter()
            .map(|l| {
                let n = |x: f64, y: f64| ((x - W as f64 / 2.0) / half, (y - H as f64 / 2.0) / half);
                let a = n(l.x1, l.y1);
                let b = n(l.x2, l.y2);
                let qa = apply(&h, a.0, a.1).unwrap();
                let qb = apply(&h, b.0, b.1).unwrap();
                let off = match l.kind {
                    LineKind::Vertical => qb.0 - qa.0,
                    LineKind::Horizontal => qb.1 - qa.1,
                };
                off.abs() * half
            })
            .fold(0.0, f64::max)
    }

    #[test]
    fn identity_settings_give_identity_homography() {
        let s = PerspectiveSettings::default();
        assert!(s.is_identity());
        for (a, b) in s.inverse(F).iter().zip(IDENTITY.iter()) {
            assert!((a - b).abs() < 1e-12);
        }
        assert_eq!(s.aspect_factors(), (1.0, 1.0));
    }

    #[test]
    fn inverse_undoes_forward() {
        let s = PerspectiveSettings {
            vertical: 30.0,
            horizontal: -20.0,
            rotation: 4.0,
            aspect: 0.0,
        };
        let (x, y) = (0.3, -0.25);
        let (u, v) = apply(&s.forward(F), x, y).unwrap();
        let (x2, y2) = apply(&s.inverse(F), u, v).unwrap();
        assert!((x - x2).abs() < 1e-12 && (y - y2).abs() < 1e-12);
    }

    #[test]
    fn two_vertical_lines_of_a_tilted_camera_give_positive_vertical() {
        // Building edges at x = ±3 m, 10 m away, camera tilted up 20°.
        let tilt = 20.0;
        let lines = [
            line(
                LineKind::Vertical,
                [-3.0, 2.0, 10.0],
                [-3.0, -6.0, 10.0],
                tilt,
                0.0,
                0.0,
            ),
            line(
                LineKind::Vertical,
                [3.0, 2.0, 10.0],
                [3.0, -6.0, 10.0],
                tilt,
                0.0,
                0.0,
            ),
        ];
        let s = solve(&lines, W, H, F, PerspectiveSettings::default());
        assert!((s.vertical - tilt / DEGREES_PER_STEP).abs() < 0.1, "{s:?}");
        assert!(s.rotation.abs() < 0.05, "{s:?}");
        assert!(max_error_px(&lines, &s) < 0.5);
    }

    #[test]
    fn horizontal_lines_of_a_panned_camera_give_positive_horizontal() {
        // Facade 10 m away (plane z = 10), camera turned 15° to the right.
        let pan = 15.0;
        let lines = [
            line(
                LineKind::Horizontal,
                [-4.0, -2.0, 10.0],
                [4.0, -2.0, 10.0],
                0.0,
                pan,
                0.0,
            ),
            line(
                LineKind::Horizontal,
                [-4.0, 1.5, 10.0],
                [4.0, 1.5, 10.0],
                0.0,
                pan,
                0.0,
            ),
        ];
        let s = solve(&lines, W, H, F, PerspectiveSettings::default());
        assert!((s.horizontal - pan / DEGREES_PER_STEP).abs() < 0.1, "{s:?}");
        assert!(max_error_px(&lines, &s) < 0.5);
    }

    #[test]
    fn one_line_only_solves_rotation() {
        let roll = 3.0;
        let lines = [line(
            LineKind::Vertical,
            [0.5, 2.0, 10.0],
            [0.5, -2.0, 10.0],
            0.0,
            0.0,
            roll,
        )];
        let s = solve(&lines, W, H, F, PerspectiveSettings::default());
        assert_eq!(s.vertical, 0.0);
        assert!((s.rotation - roll).abs() < 0.05, "{s:?}");
    }

    #[test]
    fn tilt_pan_and_roll_together() {
        let (tilt, pan, roll) = (12.0, -8.0, 2.0);
        let v = |x: f64| {
            line(
                LineKind::Vertical,
                [x, 2.0, 10.0],
                [x, -5.0, 10.0],
                tilt,
                pan,
                roll,
            )
        };
        let h = |y: f64| {
            line(
                LineKind::Horizontal,
                [-4.0, y, 10.0],
                [4.0, y, 10.0],
                tilt,
                pan,
                roll,
            )
        };
        let lines = [v(-3.0), v(3.0), h(-3.0), h(1.0)];
        let s = solve(&lines, W, H, F, PerspectiveSettings::default());
        assert!(max_error_px(&lines, &s) < 0.5, "{s:?}");
        assert!((s.vertical - tilt / DEGREES_PER_STEP).abs() < 0.5, "{s:?}");
    }

    #[test]
    fn aspect_is_area_preserving_and_positive_stretches_vertically() {
        let s = PerspectiveSettings {
            aspect: 50.0,
            ..Default::default()
        };
        let (ax, ay) = s.aspect_factors();
        assert!((ax * ay - 1.0).abs() < 1e-12);
        assert!((ay / ax - 1.5).abs() < 1e-12);
    }
}
