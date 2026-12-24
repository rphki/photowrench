/** Order of the images in the overview (and so for paging). Desktop only: the web app lists by name. */
import { platform, type ImageEntry } from "./api";

export type SortKey = "name" | "taken" | "modified";
export const sortKeys: SortKey[] = ["name", "taken", "modified"];

export interface ImageSort {
  key: SortKey;
  descending: boolean;
}

const SORT = "photowrench.sort";
const byName: ImageSort = { key: "name", descending: false };

/** The remembered order. */
export function imageSort(): ImageSort {
  if (!platform.files) return byName;
  const [key, direction] = (localStorage.getItem(SORT) ?? "").split(" ");
  const known = sortKeys.find((k) => k === key);
  return known ? { key: known, descending: direction === "descending" } : byName;
}

export function storeSort(sort: ImageSort) {
  localStorage.setItem(SORT, `${sort.key} ${sort.descending ? "descending" : "ascending"}`);
}

/** Dates taken by path and modification time, `null` without EXIF date. */
const dates = new Map<string, number | null>();
const dateKey = (entry: ImageEntry) => `${entry.path}|${entry.modified}`;

/** EXIF dates have no time zone: local time, like the file date when it is shown. */
function parseDate(exif: string | null): number | null {
  const m = exif?.match(/^(\d{4})[-:](\d{2})[-:](\d{2})[ T](\d{2}):(\d{2}):(\d{2})/);
  // Cameras without a set clock write zeros.
  return m && +m[1] ? new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]).getTime() : null;
}

async function readDates(images: ImageEntry[]) {
  const missing = images.filter((entry) => !dates.has(dateKey(entry)));
  if (!missing.length || !platform.files) return;
  try {
    const found = await platform.files.datesTaken(missing.map((entry) => entry.path));
    missing.forEach((entry, i) => dates.set(dateKey(entry), parseDate(found[i])));
  } catch (error) {
    // E.g. a file vanished: use the file dates.
    console.warn("Reading dates failed:", error);
  }
}

/** Sorts `images`, which are listed by name; images with the same date stay in name order. */
export async function sortImages(images: ImageEntry[], { key, descending }: ImageSort): Promise<ImageEntry[]> {
  if (key === "name") return descending ? images.toReversed() : images;
  if (key === "taken") await readDates(images);
  const value = (entry: ImageEntry) => (key === "taken" ? (dates.get(dateKey(entry)) ?? entry.modified) : entry.modified);
  const sign = descending ? -1 : 1;
  return images.toSorted((a, b) => sign * (value(a) - value(b)));
}
