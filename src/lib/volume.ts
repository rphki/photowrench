import { invoke } from "@tauri-apps/api/core";
import type { SaveMode, SaveResult } from "./api";

/** Volume Deformation modes as in DxO ViewPoint. */
export type VolumeMode = "off" | "horizontal-vertical" | "diagonal";

/** Correction settings. Same fields as `VolumeSettings` in `src-tauri/src/volume.rs`. */
export interface VolumeSettings {
  mode: VolumeMode;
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

/** Shader constants computed by the backend (see `Mapping` in volume.rs). */
export interface VolumeMapping {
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

export function defaultVolume(): VolumeSettings {
  return { mode: "off", ...SLIDER_DEFAULTS, focalLength35mm: DEFAULT_FOCAL_LENGTH, autoCrop: true };
}

/** Replaces invalid input (e.g. an empty focal length field) with sensible values. */
export function sanitized(settings: VolumeSettings): VolumeSettings {
  const focal = Number(settings.focalLength35mm);
  return {
    ...settings,
    focalLength35mm: Number.isFinite(focal) && focal > 0 ? focal : DEFAULT_FOCAL_LENGTH,
  };
}

export function volumeMapping(settings: VolumeSettings, width: number, height: number): Promise<VolumeMapping> {
  return invoke("volume_mapping", { settings, width, height });
}

/** Corrected image as JPEG, computed on the CPU in Rust (`size` 0 = full resolution). */
export async function renderCorrected(path: string, settings: VolumeSettings, size: number): Promise<Blob> {
  const data = await invoke<ArrayBuffer>("render_corrected", { path, settings, size });
  return new Blob([data], { type: "image/jpeg" });
}

/** Comparison key for detecting unsaved changes. */
export function volumeKey(settings: VolumeSettings): string {
  const s = sanitized(settings);
  return JSON.stringify([s.mode, s.horizontal, s.vertical, s.diagonal, s.focalLength35mm, s.autoCrop]);
}

/** Computes the correction at full resolution and saves it (see `save.rs`). */
export function saveCorrected(path: string, settings: VolumeSettings, mode: SaveMode): Promise<SaveResult> {
  return invoke("save_corrected", { path, settings, mode });
}
