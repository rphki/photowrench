//! Volume-Deformation-Korrektur nach dem Vorbild von DxO ViewPoint.
//!
//! Weitwinkelaufnahmen (rektilineare Projektion, `r = f·tan θ`) ziehen Gegenstände am Bildrand
//! in die Breite: Köpfe werden zu Eiern, Kugeln zu Ellipsen. Die Korrektur bildet das Foto auf
//! eine Projektion ab, die Formen besser erhält. Wie DxO gibt es zwei Arten:
//!
//! * **Horizontal/Vertikal** (zylindrisch): wirkt nur entlang der horizontalen Achse, senkrechte
//!   Linien bleiben gerade. Gedacht für Gruppenfotos, bei denen die Personen am linken und
//!   rechten Rand verzerrt sind. Regler *Horizontal* (0–200, Standard 100) und *Vertikal*
//!   (0–100, Standard 0).
//! * **Diagonal** (sphärisch/radial): wirkt in alle Richtungen vom Bildmittelpunkt aus, gedacht
//!   für Motive, die zu den Ecken hin gestreckt sind. Regler *Intensität* (0–200, Standard 150).
//!
//! Die Stärke hängt von der Brennweite ab, die aus den EXIF-Daten kommt (Kleinbild-Äquivalent).
//!
//! ## Projektionsfamilie
//!
//! Beide Modi verwenden dieselbe Familie von Abbildungen eines Winkels `φ` auf eine Bildkoordinate:
//! `g_k(φ) = tan(kφ)/k` für `k > 0`, `φ` für `k = 0`, `sin(cφ)/c` mit `c = −k` für `k < 0`.
//! `k = 1` ist rektilinear (keine Korrektur), `k = ½` stereografisch (winkeltreu),
//! `k = 0` abstandstreu (zylindrisch), `k = −½` flächentreu, `k = −1` orthografisch.
//!
//! Dieselben Formeln stehen im Shader der GPU-Vorschau (`src/lib/volumeShader.ts`).
//! Wer hier etwas ändert, muss den Shader mitziehen.

use image::{DynamicImage, ImageBuffer, Pixel};
use serde::{Deserialize, Serialize};

/// Diagonale des Kleinbildformats (36 × 24 mm) in mm.
pub const FULL_FRAME_DIAGONAL_MM: f64 = 43.266_615;
/// Brennweite, wenn das Foto keine EXIF-Angabe hat: Hauptkamera aktueller Smartphones.
pub const DEFAULT_FOCAL_LENGTH_35MM: f64 = 26.0;

#[derive(Serialize, Deserialize, Clone, Copy, Debug, PartialEq, Eq, Default)]
#[serde(rename_all = "kebab-case")]
pub enum VolumeMode {
    #[default]
    Off,
    HorizontalVertical,
    Diagonal,
}

/// Einstellungen wie in der DxO-Palette „Volume Deformation“.
#[derive(Serialize, Deserialize, Clone, Copy, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct VolumeSettings {
    pub mode: VolumeMode,
    /// 0–200. 100 erhält die Proportionen am Rand, weniger streckt zum Rand hin,
    /// mehr staucht zur Mitte hin.
    pub horizontal: f64,
    /// 0–100. Staucht den Inhalt am linken und rechten Rand vertikal.
    pub vertical: f64,
    /// 0–200. Stärke der diagonalen Korrektur.
    pub diagonal: f64,
    /// Brennweite als Kleinbild-Äquivalent in mm.
    pub focal_length_35mm: f64,
    /// Bild so weit vergrößern, dass keine leeren Ränder entstehen.
    pub auto_crop: bool,
}

impl Default for VolumeSettings {
    fn default() -> Self {
        Self {
            mode: VolumeMode::Off,
            horizontal: 100.0,
            vertical: 0.0,
            diagonal: 150.0,
            focal_length_35mm: DEFAULT_FOCAL_LENGTH_35MM,
            auto_crop: true,
        }
    }
}

/// Aus den Einstellungen abgeleitete Konstanten, die CPU und GPU gleichermaßen verwenden.
///
/// Koordinaten sind auf die halbe Bilddiagonale normiert und auf die Bildmitte bezogen;
/// damit ist die Abbildung unabhängig von der Auflösung.
#[derive(Serialize, Clone, Copy, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Mapping {
    /// 0 = aus, 1 = horizontal/vertikal, 2 = diagonal.
    pub mode: u32,
    /// Parameter der Projektionsfamilie.
    pub k: f64,
    /// Exponent der vertikalen Stauchung (nur Modus 1).
    pub q: f64,
    /// Brennweite in Einheiten der halben Bilddiagonale.
    pub focal: f64,
    /// Zoom des Ergebnisses: < 1 vergrößert, um leere Ränder abzuschneiden.
    pub scale: f64,
    /// Halbe Bildbreite und -höhe in normierten Koordinaten (`half_w² + half_h² = 1`).
    pub half_w: f64,
    pub half_h: f64,
}

impl Mapping {
    pub fn new(settings: &VolumeSettings, width: u32, height: u32) -> Self {
        let diag = (width as f64).hypot(height as f64).max(1.0);
        let half_w = width as f64 / diag;
        let half_h = height as f64 / diag;
        let focal = 2.0 * settings.focal_length_35mm.clamp(8.0, 300.0) / FULL_FRAME_DIAGONAL_MM;

        let (mode, k, q) = match settings.mode {
            VolumeMode::Off => (0, 1.0, 0.0),
            VolumeMode::HorizontalVertical => {
                let q = (settings.vertical / 100.0).clamp(0.0, 1.0);
                // Ohne vertikale Stauchung ist k = ½ (stereografisch) nahezu winkeltreu,
                // mit voller vertikaler Stauchung ist es k = 0 (zylindrisch, exakt winkeltreu
                // auf dem Horizont). Horizontal = 100 trifft jeweils diesen Punkt.
                let h = (settings.horizontal / 100.0).clamp(0.0, 2.0);
                (1, (1.0 - h * (0.5 + 0.5 * q)).clamp(-1.0, 1.0), q)
            }
            VolumeMode::Diagonal => {
                // Intensität 150 (DxO-Standard) = stereografisch, 0 = keine Korrektur.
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

    /// Ordnet einem Punkt des Ergebnisses den Punkt im Original zu (beide normiert).
    /// `None`, wenn der Punkt außerhalb der Projektion liegt.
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

    /// Größter Zoomfaktor, bei dem der ganze Rand des Ergebnisses im Original liegt.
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

/// Umkehrung von `g_k`: Bildkoordinate → Winkel. `None` außerhalb des Definitionsbereichs
/// oder wenn der Winkel 90° erreicht (dort gibt es im rektilinearen Original keinen Punkt).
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

/// Wendet die Korrektur in voller Auflösung an. Bildpunkte ohne Entsprechung werden schwarz.
pub fn apply(img: &DynamicImage, settings: &VolumeSettings) -> DynamicImage {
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
            // Bildpunktmitte, auf halbe Diagonale normiert.
            let y = (row as f64 + 0.5 - cy) / half;
            for col in 0..w as usize {
                let x = (col as f64 + 0.5 - cx) / half;
                let Some((sx, sy)) = mapping.source_of(x, y) else {
                    continue;
                };
                // Zurück in Pixelkoordinaten; interpolate_bilinear erwartet Ursprünge, nicht Mitten.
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

    fn settings(mode: VolumeMode) -> VolumeSettings {
        VolumeSettings {
            mode,
            ..Default::default()
        }
    }

    #[test]
    fn off_is_identity() {
        let m = Mapping::new(&settings(VolumeMode::Off), 4032, 3024);
        assert_eq!(m.source_of(0.3, -0.2), Some((0.3, -0.2)));
        assert_eq!(m.scale, 1.0);
    }

    #[test]
    fn zero_strength_is_identity() {
        let s = VolumeSettings {
            horizontal: 0.0,
            ..settings(VolumeMode::HorizontalVertical)
        };
        let m = Mapping::new(&s, 4032, 3024);
        let (x, y) = m.source_of(0.7, 0.5).unwrap();
        assert!((x - 0.7).abs() < 1e-9 && (y - 0.5).abs() < 1e-9);
        assert_eq!(m.scale, 1.0);

        let s = VolumeSettings {
            diagonal: 0.0,
            ..settings(VolumeMode::Diagonal)
        };
        let (x, y) = Mapping::new(&s, 4032, 3024).source_of(0.7, 0.5).unwrap();
        assert!((x - 0.7).abs() < 1e-9 && (y - 0.5).abs() < 1e-9);
    }

    #[test]
    fn centre_stays_fixed_and_edges_are_compressed() {
        for mode in [VolumeMode::HorizontalVertical, VolumeMode::Diagonal] {
            let s = VolumeSettings {
                auto_crop: false,
                ..settings(mode)
            };
            let m = Mapping::new(&s, 4032, 3024);
            assert_eq!(m.source_of(0.0, 0.0), Some((0.0, 0.0)));
            // Ein Punkt am Rand des Ergebnisses kommt von weiter außen im Original.
            let (sx, _) = m.source_of(0.6, 0.0).unwrap();
            assert!(sx > 0.6, "{mode:?}: {sx}");
        }
    }

    #[test]
    fn horizontal_vertical_keeps_vertical_lines_straight() {
        let s = VolumeSettings {
            vertical: 60.0,
            ..settings(VolumeMode::HorizontalVertical)
        };
        let m = Mapping::new(&s, 4032, 3024);
        let (x1, _) = m.source_of(0.5, -0.4).unwrap();
        let (x2, _) = m.source_of(0.5, 0.4).unwrap();
        assert!((x1 - x2).abs() < 1e-12);
    }

    #[test]
    fn auto_crop_fills_the_frame() {
        for mode in [VolumeMode::HorizontalVertical, VolumeMode::Diagonal] {
            let s = VolumeSettings {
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
        let s = settings(VolumeMode::Diagonal);
        let a = Mapping::new(&s, 4032, 3024);
        let b = Mapping::new(&s, 2048, 1536);
        assert!((a.scale - b.scale).abs() < 1e-9);
    }

    #[test]
    fn horizontal_100_without_vertical_roughly_keeps_proportions() {
        // Ein kleines Quadrat am Rand soll nach der Korrektur etwa quadratisch sein.
        let s = VolumeSettings {
            auto_crop: false,
            ..settings(VolumeMode::HorizontalVertical)
        };
        let m = Mapping::new(&s, 4032, 3024);
        // Wie wirkt die Korrektur auf ein Objekt, das im Original bei x = 0.8 liegt?
        // Rektilinear ist es dort horizontal um 1/cos²φ und vertikal um 1/cosφ gestreckt.
        let f = m.focal;
        let phi = (0.8_f64 / f).atan();
        let src_aspect = phi.cos(); // Höhe/Breite im Original
        // Ableitungen der Rückabbildung an der entsprechenden Stelle des Ergebnisses.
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
        let out = apply(&img, &settings(VolumeMode::Diagonal)).to_rgb8();
        assert_eq!(out.dimensions(), (301, 201));
        assert_eq!(out.get_pixel(150, 100), img.to_rgb8().get_pixel(150, 100));
        // Mit automatischem Zuschnitt bleibt keine Ecke schwarz.
        assert_ne!(out.get_pixel(0, 0).0, [0, 0, 0]);
        assert_ne!(out.get_pixel(300, 200).0, [0, 0, 0]);
    }

    #[test]
    fn settings_use_camel_case_and_kebab_mode() {
        let json = r#"{"mode":"horizontal-vertical","horizontal":120,"vertical":30,"diagonal":150,"focalLength35mm":13,"autoCrop":false}"#;
        let s: VolumeSettings = serde_json::from_str(json).unwrap();
        assert_eq!(s.mode, VolumeMode::HorizontalVertical);
        assert_eq!(s.focal_length_35mm, 13.0);
        assert!(!s.auto_crop);
    }
}
