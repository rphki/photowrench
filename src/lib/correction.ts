import { invoke } from "@tauri-apps/api/core";
import type { SaveMode, SaveResult } from "./api";

/**
 * Correction settings and the shader constants. The types mirror `crates/core/src/correction.rs`,
 * `edge_stretch.rs` and `perspective.rs`; change them together.
 */

/** Edge Stretch Correction modes (modeled on the volume deformation tool of DxO ViewPoint). */
export type EdgeStretchMode = "off" | "horizontal-vertical" | "diagonal";

export interface EdgeStretchSettings {
  mode: EdgeStretchMode;
  /** 0–200, default 100: proportions at the edge preserved. */
  horizontal: number;
  /** 0–100, default 0: vertical squeeze at the left and right edges. */
  vertical: number;
  /** 0–200, default 150: intensity of the diagonal correction. */
  diagonal: number;
}

export interface PerspectiveSettings {
  /** −100…100: tilt of the virtual camera (0.4° per step). */
  vertical: number;
  /** −100…100: pan of the virtual camera. */
  horizontal: number;
  /** −20…20 degrees. */
  rotation: number;
  /** −50…50: positive stretches vertically. */
  aspect: number;
}

/** Same shape as `Settings` in `crates/core/src/correction.rs`. */
export interface CorrectionSettings {
  /** Focal length as 35 mm equivalent in mm. */
  focalLength35mm: number;
  /** Enlarge so no empty borders remain. */
  autoCrop: boolean;
  edgeStretch: EdgeStretchSettings;
  perspective: PerspectiveSettings;
}

export type LineKind = "vertical" | "horizontal";

/** Guide line in pixel coordinates of the preview image (see `GuideLine` in perspective.rs). */
export interface GuideLine {
  kind: LineKind;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

/** Shader constants computed by the core (see `Mapping` in correction.rs). */
export interface CorrectionMapping {
  active: boolean;
  focal: number;
  scale: number;
  halfW: number;
  halfH: number;
  aspect: [number, number];
  edge: { mode: number; k: number; q: number };
  /** Inverse homography, row-major. */
  homography: number[];
}

/** Focal length when the photo has no EXIF value (main camera of current smartphones). */
export const DEFAULT_FOCAL_LENGTH = 26;

export const EDGE_STRETCH_DEFAULTS = { horizontal: 100, vertical: 0, diagonal: 150 } as const;
export const PERSPECTIVE_DEFAULTS: PerspectiveSettings = { vertical: 0, horizontal: 0, rotation: 0, aspect: 0 };
/** Slider ranges of the perspective settings (see perspective.rs). */
export const PERSPECTIVE_RANGES = { vertical: 100, horizontal: 100, rotation: 20, aspect: 50 } as const;
/** Guide lines per direction. */
export const MAX_LINES_PER_KIND = 2;

export function defaultSettings(focalLength35mm = DEFAULT_FOCAL_LENGTH): CorrectionSettings {
  return {
    focalLength35mm,
    autoCrop: true,
    edgeStretch: { mode: "off", ...EDGE_STRETCH_DEFAULTS },
    perspective: { ...PERSPECTIVE_DEFAULTS },
  };
}

/** True if at least one correction changes the image (see `Settings::is_active`). */
export function isActive(s: CorrectionSettings): boolean {
  const p = s.perspective;
  return s.edgeStretch.mode !== "off" || p.vertical !== 0 || p.horizontal !== 0 || p.rotation !== 0 || p.aspect !== 0;
}

/** Replaces invalid input (e.g. an empty focal length field) with sensible values. */
export function sanitized(settings: CorrectionSettings): CorrectionSettings {
  const focal = Number(settings.focalLength35mm);
  const num = (v: unknown) => (Number.isFinite(Number(v)) ? Number(v) : 0);
  const p = settings.perspective;
  return {
    ...settings,
    focalLength35mm: Number.isFinite(focal) && focal > 0 ? focal : DEFAULT_FOCAL_LENGTH,
    perspective: {
      vertical: num(p.vertical),
      horizontal: num(p.horizontal),
      rotation: num(p.rotation),
      aspect: num(p.aspect),
    },
  };
}

export function correctionMapping(settings: CorrectionSettings, width: number, height: number): Promise<CorrectionMapping> {
  return invoke("correction_mapping", { settings, width, height });
}

/** Perspective settings that make the guide lines vertical/horizontal. */
export function solvePerspective(
  lines: GuideLine[],
  width: number,
  height: number,
  settings: CorrectionSettings,
): Promise<PerspectiveSettings> {
  return invoke("solve_perspective", { lines, width, height, settings });
}

/** Corrected image as JPEG, computed on the CPU in Rust (`size` 0 = full resolution). */
export async function renderCorrected(path: string, settings: CorrectionSettings, size: number): Promise<Blob> {
  const data = await invoke<ArrayBuffer>("render_corrected", { path, settings, size });
  return new Blob([data], { type: "image/jpeg" });
}

/** Comparison key for detecting unsaved changes. */
export function correctionKey(settings: CorrectionSettings): string {
  return JSON.stringify(sanitized(settings));
}

/** Computes the correction at full resolution and saves it (see `save.rs`). */
export function saveCorrected(path: string, settings: CorrectionSettings, mode: SaveMode): Promise<SaveResult> {
  return invoke("save_corrected", { path, settings, mode });
}
