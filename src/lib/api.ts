/**
 * Image access for the UI. Delegates to the platform (`#platform`: desktop or web), so components
 * don't care where images come from.
 */
import { platform } from "#platform";
import { formatNumber } from "./i18n";
import type { ImageInfo } from "./platform/types";

export type { ImageEntry, ImageInfo, SaveMode, SaveResult, SaveTarget } from "./platform/types";
export { platform };

/** Sizes in which images are served. 0 = full resolution. */
export const THUMB = 512;
export const PREVIEW = 2048;
export const FULL = 0;

export function imageInfo(path: string): Promise<ImageInfo> {
  return platform.imageInfo(path);
}

/** URL of the image in the requested size ("" while the browser still prepares it). */
export const imageUrl = platform.imageUrl;

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${formatNumber(bytes)} B`;
  if (bytes < 1024 * 1024) return `${formatNumber(bytes / 1024, { maximumFractionDigits: 0 })} KB`;
  return `${formatNumber(bytes / 1024 / 1024, { minimumFractionDigits: 1, maximumFractionDigits: 1 })} MB`;
}
