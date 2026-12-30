/** Recently opened folders for the start page, each with a small picture of its first images. */
import { THUMB, imageUrl, type ImageEntry } from "./api";
import { features } from "./features";

const RECENT = "photowrench.recent";
const MAX = 8;
const WIDTH = 480;
const HEIGHT = 256;
const GAP = 6;

export interface RecentFolder {
  path: string;
  count: number;
  /** Data URL, as images are only served from the opened folder. Empty without images. */
  picture: string;
}

export function recentFolders(): RecentFolder[] {
  if (!features.recentFolders) return [];
  try {
    const list = JSON.parse(localStorage.getItem(RECENT) ?? "[]");
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

function store(list: RecentFolder[]) {
  localStorage.setItem(RECENT, JSON.stringify(list.slice(0, MAX)));
}

/** Deletes the list an earlier version has stored, if the feature is off. */
export function clearDisabledRecent() {
  if (!features.recentFolders) localStorage.removeItem(RECENT);
}

export function forgetFolder(path: string) {
  if (!features.recentFolders) return;
  store(recentFolders().filter((folder) => folder.path !== path));
}

export async function rememberFolder(path: string, images: ImageEntry[]) {
  if (!features.recentFolders) return;
  const known = recentFolders().find((folder) => folder.path === path);
  const put = (picture: string) =>
    store([{ path, count: images.length, picture }, ...recentFolders().filter((folder) => folder.path !== path)]);
  put(known?.picture ?? "");
  const picture = await collage(images.slice(0, 3)).catch(() => "");
  // Another folder may have been opened meanwhile.
  store(recentFolders().map((folder) => (folder.path === path ? { ...folder, picture } : folder)));
}

/** One image fills the picture; of three, the first is large and the others are stacked beside it. */
async function collage(images: ImageEntry[]): Promise<string> {
  const loaded = await Promise.all(images.map(loadImage));
  const found = loaded.filter((image) => image !== null);
  if (!found.length) return "";
  const canvas = document.createElement("canvas");
  canvas.width = WIDTH;
  canvas.height = HEIGHT;
  const context = canvas.getContext("2d")!;
  const side = found.length > 1 ? 160 : 0;
  const rows = found.length - 1;
  const height = (HEIGHT - GAP * (rows - 1)) / rows;
  context.fillStyle = "#161618";
  context.fillRect(0, 0, WIDTH, HEIGHT);
  cover(context, found[0], 0, 0, side ? WIDTH - side - GAP : WIDTH, HEIGHT);
  found.slice(1).forEach((image, i) => cover(context, image, WIDTH - side, i * (height + GAP), side, height));
  return canvas.toDataURL("image/jpeg", 0.75);
}

function loadImage(entry: ImageEntry): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const image = new Image();
    image.crossOrigin = "anonymous";
    image.onload = () => resolve(image);
    image.onerror = () => resolve(null);
    image.src = imageUrl(entry, THUMB);
  });
}

function cover(c: CanvasRenderingContext2D, image: HTMLImageElement, x: number, y: number, w: number, h: number) {
  const scale = Math.max(w / image.naturalWidth, h / image.naturalHeight);
  const sw = w / scale;
  const sh = h / scale;
  c.drawImage(image, (image.naturalWidth - sw) / 2, (image.naturalHeight - sh) / 2, sw, sh, x, y, w, h);
}
