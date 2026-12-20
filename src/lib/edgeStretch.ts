import { invoke } from "@tauri-apps/api/core";
import type { SaveMode, SaveResult } from "./api";

/** Edge Stretch Correction modes (modeled on the volume deformation tool of DxO ViewPoint). */
export type EdgeStretchMode = "off" | "horizontal-vertical" | "diagonal";

/** Correction settings. Same fields as `EdgeStretchSettings` in `src-tauri/src/edge_stretch.rs`. */
export interface EdgeStretchSettings {
  mode: EdgeStretchMode;
  /** 0–200, default 100: proportions at the edge preserved. */
  horizontal: number;
  /** 0–100, default 0: vertical squeeze at the left and right edges. */
  vertical: number;
  /** 0–200, default 150: intensity of the diagonal correction. */
  diagonal: number;
  /** Focal length as 35 mm equivalent in mm. */
  focalLength35mm: number;
  /** Enlarge so no empty borders remain. */
  autoCrop: boolean;
}

/** Shader constants computed by the backend (see `Mapping` in edge_stretch.rs). */
export interface EdgeStretchMapping {
  mode: number;
  k: number;
  q: number;
  focal: number;
  scale: number;
  halfW: number;
  halfH: number;
}

/** Focal length when the photo has no EXIF value (main camera of current smartphones). */
export const DEFAULT_FOCAL_LENGTH = 26;

export const SLIDER_DEFAULTS = { horizontal: 100, vertical: 0, diagonal: 150 } as const;

export function defaultEdgeStretch(): EdgeStretchSettings {
  return { mode: "off", ...SLIDER_DEFAULTS, focalLength35mm: DEFAULT_FOCAL_LENGTH, autoCrop: true };
}

/** Replaces invalid input (e.g. an empty focal length field) with sensible values. */
export function sanitized(settings: EdgeStretchSettings): EdgeStretchSettings {
  const focal = Number(settings.focalLength35mm);
  return {
    ...settings,
    focalLength35mm: Number.isFinite(focal) && focal > 0 ? focal : DEFAULT_FOCAL_LENGTH,
  };
}

export function edgeStretchMapping(settings: EdgeStretchSettings, width: number, height: number): Promise<EdgeStretchMapping> {
  return invoke("edge_stretch_mapping", { settings, width, height });
}

/** Corrected image as JPEG, computed on the CPU in Rust (`size` 0 = full resolution). */
export async function renderCorrected(path: string, settings: EdgeStretchSettings, size: number): Promise<Blob> {
  const data = await invoke<ArrayBuffer>("render_corrected", { path, settings, size });
  return new Blob([data], { type: "image/jpeg" });
}

/** Comparison key for detecting unsaved changes. */
export function edgeStretchKey(settings: EdgeStretchSettings): string {
  const s = sanitized(settings);
  return JSON.stringify([s.mode, s.horizontal, s.vertical, s.diagonal, s.focalLength35mm, s.autoCrop]);
}

/** Computes the correction at full resolution and saves it (see `save.rs`). */
export function saveCorrected(path: string, settings: EdgeStretchSettings, mode: SaveMode): Promise<SaveResult> {
  return invoke("save_corrected", { path, settings, mode });
}
