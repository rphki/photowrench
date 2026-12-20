import { invoke } from "@tauri-apps/api/core";
import type { SaveMode, SaveResult } from "./api";

/** Modi der Volume-Deformation wie in DxO ViewPoint. */
export type VolumeMode = "off" | "horizontal-vertical" | "diagonal";

/** Einstellungen der Korrektur. Gleiche Felder wie `VolumeSettings` in `src-tauri/src/volume.rs`. */
export interface VolumeSettings {
  mode: VolumeMode;
  /** 0–200, Standard 100: Proportionen am Rand erhalten. */
  horizontal: number;
  /** 0–100, Standard 0: vertikale Stauchung am linken und rechten Rand. */
  vertical: number;
  /** 0–200, Standard 150: Intensität der diagonalen Korrektur. */
  diagonal: number;
  /** Brennweite als Kleinbild-Äquivalent in mm. */
  focalLength35mm: number;
  /** Vergrößern, damit keine leeren Ränder entstehen. */
  autoCrop: boolean;
}

/** Vom Backend berechnete Konstanten für den Shader (siehe `Mapping` in volume.rs). */
export interface VolumeMapping {
  mode: number;
  k: number;
  q: number;
  focal: number;
  scale: number;
  halfW: number;
  halfH: number;
}

/** Brennweite, wenn das Foto keine EXIF-Angabe hat (Hauptkamera aktueller Smartphones). */
export const DEFAULT_FOCAL_LENGTH = 26;

export const SLIDER_DEFAULTS = { horizontal: 100, vertical: 0, diagonal: 150 } as const;

export function defaultVolume(): VolumeSettings {
  return { mode: "off", ...SLIDER_DEFAULTS, focalLength35mm: DEFAULT_FOCAL_LENGTH, autoCrop: true };
}

/** Ungültige Eingaben (z. B. ein leeres Brennweitenfeld) durch sinnvolle Werte ersetzen. */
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

/** Korrigiertes Bild als JPEG, auf der CPU in Rust gerechnet (`size` 0 = volle Auflösung). */
export async function renderCorrected(path: string, settings: VolumeSettings, size: number): Promise<Blob> {
  const data = await invoke<ArrayBuffer>("render_corrected", { path, settings, size });
  return new Blob([data], { type: "image/jpeg" });
}

/** Vergleichswert, um ungesicherte Änderungen zu erkennen. */
export function volumeKey(settings: VolumeSettings): string {
  const s = sanitized(settings);
  return JSON.stringify([s.mode, s.horizontal, s.vertical, s.diagonal, s.focalLength35mm, s.autoCrop]);
}

/** Rechnet die Korrektur in voller Auflösung und speichert sie (siehe `save.rs`). */
export function saveCorrected(path: string, settings: VolumeSettings, mode: SaveMode): Promise<SaveResult> {
  return invoke("save_corrected", { path, settings, mode });
}
