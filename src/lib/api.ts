import { convertFileSrc, invoke } from "@tauri-apps/api/core";

export interface ImageEntry {
  path: string;
  name: string;
  size: number;
  /** Änderungszeit in Millisekunden seit 1970. */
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

/** Größen, in denen das Backend Bilder ausliefert. 0 = volle Auflösung. */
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
  /** Die Kopie gibt es schon und würde ersetzt. */
  copyExists: boolean;
}

export type SaveMode = "overwrite" | "copy";

export interface SaveResult {
  /** Pfad der geschriebenen Datei. */
  path: string;
  /** Neu eingelesener Ordner. */
  images: ImageEntry[];
}

export function saveTarget(path: string): Promise<SaveTarget> {
  return invoke("save_target", { path });
}

/** URL, unter der das Backend das Bild in der gewünschten Größe liefert. */
export function imageUrl(entry: ImageEntry, size: number): string {
  // modified hängt dran, damit der Webview-Cache nach einer Änderung neu lädt.
  return `${convertFileSrc(entry.path, "pwimg")}?s=${size}&m=${entry.modified}`;
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}
