import { convertFileSrc, invoke } from "@tauri-apps/api/core";
import { formatNumber } from "./i18n";

export interface ImageEntry {
  path: string;
  name: string;
  size: number;
  /** Modification time in milliseconds since 1970. */
  modified: number;
}

export interface ImageInfo {
  width?: number;
  height?: number;
  dateTaken?: string;
  camera?: string;
  lens?: string;
  focalLength?: string;
  focalLength35mm?: number;
  aperture?: string;
  exposureTime?: string;
  iso?: number;
}

/** Sizes in which the backend serves images. 0 = full resolution. */
export const THUMB = 512;
export const PREVIEW = 2048;
export const FULL = 0;

export function openFolder(path: string): Promise<ImageEntry[]> {
  return invoke("open_folder", { path });
}

export function imageInfo(path: string): Promise<ImageInfo> {
  return invoke("image_info", { path });
}

export interface SaveTarget {
  copyPath: string;
  copyName: string;
  /** The copy already exists and would be replaced. */
  copyExists: boolean;
}

export type SaveMode = "overwrite" | "copy";

export interface SaveResult {
  /** Path of the written file. */
  path: string;
  /** Re-scanned folder. */
  images: ImageEntry[];
}

export function saveTarget(path: string): Promise<SaveTarget> {
  return invoke("save_target", { path });
}

/** URL at which the backend serves the image in the requested size. */
export function imageUrl(entry: ImageEntry, size: number): string {
  // modified is appended so the webview cache reloads after a change.
  return `${convertFileSrc(entry.path, "pwimg")}?s=${size}&m=${entry.modified}`;
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${formatNumber(bytes)} B`;
  if (bytes < 1024 * 1024) return `${formatNumber(bytes / 1024, { maximumFractionDigits: 0 })} KB`;
  return `${formatNumber(bytes / 1024 / 1024, { minimumFractionDigits: 1, maximumFractionDigits: 1 })} MB`;
}
