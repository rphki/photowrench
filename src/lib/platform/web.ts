/**
 * Web platform: the same core as the desktop app, compiled to WebAssembly (`crates/wasm`).
 * Images come from a file picker or, in Chromium browsers, from a folder (File System Access
 * API). Nothing leaves the device: thumbnails, previews and the full-resolution export are
 * computed in the browser, the export in a Web Worker (`renderWorker.ts`).
 */
import { SvelteMap } from "svelte/reactivity";
import type { CorrectionMapping, CorrectionSettings, Face, GuideLine, PerspectiveSettings } from "../correction";
import { dialogs } from "../dialogs.svelte";
import { t, tn } from "../i18n";
import init, * as core from "../wasm/photowrench_wasm.js";
// One copy of the .wasm file for the page and the worker (the glue has no default URL, see
// scripts/build-wasm.sh).
import wasmUrl from "../wasm/photowrench_wasm_bg.wasm?url";
import { onUpdateReady, registerServiceWorker } from "./serviceWorker";
import type { ImageEntry, ImageInfo, Opened, Platform, SaveResult, SaveTarget } from "./types";

// --- WebAssembly core on the main thread (small, fast calls) ---------------------------------

let ready: Promise<unknown> | null = null;
function wasm(): Promise<typeof core> {
  ready ??= init({ module_or_path: wasmUrl });
  return ready.then(() => core);
}

// --- Service worker (offline use, installation, Android share sheet) ---------------------------

registerServiceWorker();

/** Must match `SHARE_CACHE` in `src/service-worker/index.ts`. */
const SHARE_CACHE = "photowrench-share";

// --- Files -----------------------------------------------------------------------------------

interface Item {
  file: File;
  /** Present when the image comes from an opened folder (Chromium). */
  handle?: FileSystemFileHandle;
}

const IMAGE_EXTENSIONS = ["jpg", "jpeg", "png", "heic", "heif", "tif", "tiff", "webp", "gif", "bmp"];
const items = new Map<string, Item>();
let folder: FileSystemDirectoryHandle | null = null;

function extension(name: string): string {
  const i = name.lastIndexOf(".");
  return i < 0 ? "" : name.slice(i + 1).toLowerCase();
}

function isImage(file: File | { name: string; type?: string }): boolean {
  return IMAGE_EXTENSIONS.includes(extension(file.name)) || (file.type ?? "").startsWith("image/");
}

function isHeic(name: string): boolean {
  return ["heic", "heif"].includes(extension(name));
}

function entryOf(id: string, file: File): ImageEntry {
  return { path: id, name: file.name, size: file.size, modified: file.lastModified };
}

const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: "base" });

/** Reads all images directly in the opened folder (not recursive, natural sort). */
async function scanFolder(dir: FileSystemDirectoryHandle): Promise<ImageEntry[]> {
  const found: ImageEntry[] = [];
  items.clear();
  revokeAll();
  // `values()` is not in every TypeScript DOM lib yet.
  const entries = (dir as unknown as { values(): AsyncIterable<FileSystemHandle> }).values();
  for await (const handle of entries) {
    if (handle.kind !== "file" || handle.name.startsWith(".") || !isImage(handle)) continue;
    const fileHandle = handle as FileSystemFileHandle;
    const file = await fileHandle.getFile();
    items.set(file.name, { file, handle: fileHandle });
    found.push(entryOf(file.name, file));
  }
  return found.sort((a, b) => collator.compare(a.name, b.name));
}

type DirectoryPicker = (options?: { mode?: "read" | "readwrite"; id?: string }) => Promise<FileSystemDirectoryHandle>;
const showDirectoryPicker = (window as unknown as { showDirectoryPicker?: DirectoryPicker }).showDirectoryPicker;

/** The picker of the current image list; kept in the page so its files stay readable. */
let picker: HTMLInputElement | null = null;
/** Up to this total size, picked files are copied into memory (see `pickFiles`). */
const COPY_LIMIT = 400 * 1024 * 1024;

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Copies a picked file into memory. Reading can fail briefly on Android, so it tries again; if
 * the file stays unreadable, the original is kept (decoding tries once more later).
 */
async function copied(file: File): Promise<File> {
  for (const delay of [200, 800, 0]) {
    try {
      return new File([await file.arrayBuffer()], file.name, { type: file.type, lastModified: file.lastModified });
    } catch (error) {
      console.warn("Reading failed:", file.name, error);
      if (delay) await wait(delay);
    }
  }
  return file;
}

/** Opens a native file picker; resolves with the picked files (empty if cancelled). */
function pickFiles(): Promise<File[]> {
  return new Promise((resolve) => {
    const input = document.createElement("input");
    input.type = "file";
    // Only "image/*": iPhones then hand over HEIC photos as JPEG, which every browser can decode.
    input.accept = "image/*";
    input.multiple = true;
    input.hidden = true;
    document.body.append(input);
    input.onchange = async () => {
      picker?.remove();
      picker = input;
      const files = Array.from(input.files ?? []);
      // On Android the picked files point to the photo app's storage, and reading them can fail
      // once the picker is gone. A copy in memory stays readable.
      const total = files.reduce((sum, f) => sum + f.size, 0);
      if (total > COPY_LIMIT) return resolve(files);
      // One after the other, to keep the memory peak low; each file succeeds or fails on its own.
      const copies: File[] = [];
      for (const file of files) copies.push(await copied(file));
      resolve(copies);
    };
    input.oncancel = () => {
      input.remove();
      resolve([]);
    };
    input.click();
  });
}

// --- Image URLs (thumbnails and previews made in the browser) -----------------------------------

/** Ready URLs by `id|modified|size`. Reactive, so `imageUrl` callers update when one is ready. */
const urls = new SvelteMap<string, string>();
const pending = new Set<string>();
let queue: (() => Promise<void>)[] = [];
let running = 0;
/** Counts image lists; results for an earlier list are dropped. */
let generation = 0;
/** Phones have little memory for decoded photos (about 200 MB for 50 MP): one at a time there. */
const PARALLEL = matchMedia("(pointer: coarse)").matches ? 1 : 2;
/** Decoding can fail briefly, e.g. when memory is short: pauses in ms before the next attempts. */
const RETRY_DELAYS = [500, 1500, 4000];
/** Marks an image the browser cannot decode; makes <img> fail so the UI shows its error. */
const BROKEN = "data:,";

// Images that failed get another chance when the user returns to the app.
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState !== "visible") return;
  for (const [key, url] of [...urls]) if (url === BROKEN) urls.delete(key);
});

function revokeAll() {
  generation++;
  queue = [];
  pending.clear();
  for (const url of urls.values()) if (url.startsWith("blob:")) URL.revokeObjectURL(url);
  urls.clear();
}

function runQueue() {
  while (running < PARALLEL && queue.length > 0) {
    const job = queue.shift()!;
    running++;
    job().finally(() => {
      running--;
      runQueue();
    });
  }
}

/** Queues making the URL for `key`; failed attempts go back to the end of the queue. */
function prepare(key: string, file: File, size: number, attempt = 0) {
  const list = generation;
  queue.push(async () => {
    let url: string;
    try {
      const blob = await scaled(file, size);
      if (list !== generation) return;
      url = URL.createObjectURL(blob);
    } catch (error) {
      if (list !== generation) return;
      console.warn("Decoding failed:", file.name, error);
      if (attempt < RETRY_DELAYS.length) {
        setTimeout(() => {
          if (list === generation) prepare(key, file, size, attempt + 1);
        }, RETRY_DELAYS[attempt]);
        return;
      }
      url = BROKEN;
    }
    pending.delete(key);
    urls.set(key, url);
  });
  runQueue();
}

/** A decoded image that can be drawn on a canvas; `close` frees it. */
interface Decoded {
  source: CanvasImageSource;
  width: number;
  height: number;
  close(): void;
}

/**
 * Decodes an image file with its EXIF orientation applied. `createImageBitmap` is fast but some
 * browsers reject formats their `<img>` can show (e.g. HEIC in Safari), so it falls back to an
 * image element.
 */
async function decode(file: Blob): Promise<Decoded> {
  try {
    const bitmap = await createImageBitmap(file);
    return { source: bitmap, width: bitmap.width, height: bitmap.height, close: () => bitmap.close() };
  } catch (error) {
    const url = URL.createObjectURL(file);
    try {
      const img = new Image();
      img.src = url;
      await img.decode();
      if (!img.naturalWidth) throw error;
      return { source: img, width: img.naturalWidth, height: img.naturalHeight, close: () => URL.revokeObjectURL(url) };
    } catch {
      URL.revokeObjectURL(url);
      throw error;
    }
  }
}

async function scaled(file: File, size: number): Promise<Blob> {
  const bitmap = await decode(file);
  const canvas = document.createElement("canvas");
  try {
    const f = Math.min(1, size / Math.max(bitmap.width, bitmap.height));
    canvas.width = Math.max(1, Math.round(bitmap.width * f));
    canvas.height = Math.max(1, Math.round(bitmap.height * f));
    const ctx = canvas.getContext("2d")!;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(bitmap.source, 0, 0, canvas.width, canvas.height);
  } finally {
    bitmap.close();
  }
  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("toBlob"))), "image/jpeg", 0.88),
  );
}

// --- Export worker -----------------------------------------------------------------------------

let worker: Worker | null = null;
let jobId = 0;
const jobs = new Map<number, { resolve: (result: unknown) => void; reject: (e: Error) => void }>();

/** Runs a job in the worker (`renderWorker.ts`); resolves with its `result`. */
function inWorker<T>(message: Record<string, unknown>, transfer: Transferable[] = []): Promise<T> {
  if (!worker) {
    worker = new Worker(new URL("./renderWorker.ts", import.meta.url), { type: "module" });
    worker.postMessage({ kind: "init", wasmUrl: new URL(wasmUrl, location.href).href });
    worker.onmessage = (e: MessageEvent<{ id: number; result?: unknown; error?: string }>) => {
      const job = jobs.get(e.data.id);
      jobs.delete(e.data.id);
      if (e.data.error === undefined) job?.resolve(e.data.result);
      else job?.reject(new Error(e.data.error));
    };
  }
  const id = ++jobId;
  return new Promise<T>((resolve, reject) => {
    jobs.set(id, { resolve: resolve as (r: unknown) => void, reject });
    worker!.postMessage({ ...message, id }, transfer);
  });
}

function renderInWorker(message: Record<string, unknown>, transfer: Transferable[] = []): Promise<Uint8Array> {
  return inWorker<Uint8Array>(message, transfer);
}

/** Edge length of the image face detection runs on (same as the desktop app). */
const FACE_DETECTION_SIZE = 1200;

/** Full-resolution corrected file. HEIC (Safari only) is decoded by the browser and saved as JPEG. */
async function renderFile(item: Item, settings: CorrectionSettings, maxSize = 0): Promise<{ bytes: Uint8Array; heic: boolean }> {
  if (isHeic(item.file.name) || maxSize > 0) {
    const bitmap = await decode(item.file);
    const f = maxSize > 0 ? Math.min(1, maxSize / Math.max(bitmap.width, bitmap.height)) : 1;
    const canvas = new OffscreenCanvas(Math.round(bitmap.width * f), Math.round(bitmap.height * f));
    const ctx = canvas.getContext("2d")!;
    ctx.drawImage(bitmap.source, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    const rgba = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
    const bytes = await renderInWorker(
      { kind: "rgba", rgba, width: canvas.width, height: canvas.height, settings },
      [rgba.buffer],
    );
    return { bytes, heic: true };
  }
  const data = new Uint8Array(await item.file.arrayBuffer());
  return { bytes: await renderInWorker({ kind: "file", data, settings }, [data.buffer]), heic: false };
}

function copyName(name: string): string {
  const i = name.lastIndexOf(".");
  const stem = i < 0 ? name : name.slice(0, i);
  const ext = i < 0 ? "" : name.slice(i);
  return `${stem}_corr${isHeic(name) ? ".jpg" : ext}`;
}

function mimeOf(name: string): string {
  const ext = extension(name);
  return ext === "png" ? "image/png" : ext === "jpg" || ext === "jpeg" ? "image/jpeg" : `image/${ext}`;
}

function download(file: File) {
  const url = URL.createObjectURL(file);
  const a = document.createElement("a");
  a.href = url;
  a.download = file.name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

function item(path: string): Item {
  const found = items.get(path);
  if (!found) throw new Error(t("backend.imageNotInFolder"));
  return found;
}

function currentImages(): ImageEntry[] {
  return [...items.entries()].map(([id, i]) => entryOf(id, i.file));
}

/** Makes picked or shared files the current image list. */
function openFiles(picked: File[]): Opened | null {
  const files = picked.filter(isImage);
  if (files.length === 0) return null;
  folder = null;
  items.clear();
  revokeAll();
  const images = files.map((file, i) => {
    const id = `${i}:${file.name}`;
    items.set(id, { file });
    return entryOf(id, file);
  });
  return { folder: tn("web.picked", images.length), picked: true, images };
}

// --- Platform ----------------------------------------------------------------------------------

/** Set in vite.config.js. */
declare const __APP_VERSION__: string;

const LANGUAGE = "photowrench.language";

export const platform: Platform = {
  kind: "web",
  enterViewer: null,
  popupZoomMenu: null,
  openRequests: null,
  files: null,
  onUpdateReady,
  remembersFolder: false,
  version: async () => __APP_VERSION__,
  onAbout: null,
  // Folders need the File System Access API (Chromium on desktop).
  openModes: showDirectoryPicker && !matchMedia("(pointer: coarse)").matches ? ["folder", "images"] : ["images"],

  async uiLanguage() {
    return localStorage.getItem(LANGUAGE) ?? undefined;
  },
  rememberLanguage: (lang) => localStorage.setItem(LANGUAGE, lang),

  async choose(mode): Promise<Opened | null> {
    if (mode === "folder" && showDirectoryPicker) {
      let dir: FileSystemDirectoryHandle;
      try {
        dir = await showDirectoryPicker({ mode: "readwrite", id: "photowrench" });
      } catch {
        return null; // cancelled
      }
      folder = dir;
      return { folder: dir.name, images: await scanFolder(dir) };
    }
    return openFiles(await pickFiles());
  },

  async sharedImages() {
    if (!new URLSearchParams(location.search).has("share-target") || !("caches" in window)) return null;
    history.replaceState(null, "", location.pathname);
    const cache = await caches.open(SHARE_CACHE);
    const files: File[] = [];
    for (const request of await cache.keys()) {
      const response = await cache.match(request);
      if (!response) continue;
      const name = decodeURIComponent(response.headers.get("x-name") ?? "image.jpg");
      const lastModified = Number(response.headers.get("x-modified")) || Date.now();
      files.push(new File([await response.blob()], name, { type: response.headers.get("content-type") ?? "", lastModified }));
      await cache.delete(request);
    }
    return openFiles(files);
  },

  async reopen() {
    return null;
  },

  async imageInfo(path) {
    const { file } = item(path);
    // EXIF and the image header sit at the start of the file.
    const head = new Uint8Array(await file.slice(0, 1 << 20).arrayBuffer());
    return (await wasm()).imageInfo(head) as ImageInfo;
  },

  imageUrl(entry, size) {
    const found = items.get(entry.path);
    if (!found) return "";
    const key = `${entry.path}|${entry.modified}|${size}`;
    const url = urls.get(key);
    if (url) return url;
    if (size === 0) {
      const full = URL.createObjectURL(found.file);
      // Not reactive yet inside the template run; set it in the next microtask.
      queueMicrotask(() => urls.set(key, full));
      return full;
    }
    if (!pending.has(key)) {
      pending.add(key);
      prepare(key, found.file, size);
    }
    return "";
  },

  async correctionMapping(settings, width, height) {
    return (await wasm()).correctionMapping(settings, width, height) as CorrectionMapping;
  },

  async solvePerspective(lines: GuideLine[], width: number, height: number, settings: CorrectionSettings) {
    return (await wasm()).solvePerspective(lines, width, height, settings) as PerspectiveSettings;
  },

  async detectFaces(path) {
    const bitmap = await decode(item(path).file);
    const f = Math.min(1, FACE_DETECTION_SIZE / Math.max(bitmap.width, bitmap.height));
    const canvas = new OffscreenCanvas(Math.round(bitmap.width * f), Math.round(bitmap.height * f));
    const ctx = canvas.getContext("2d")!;
    ctx.drawImage(bitmap.source, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    const rgba = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
    const gray = new Uint8Array(canvas.width * canvas.height);
    for (let i = 0, j = 0; j < gray.length; i += 4, j++) {
      gray[j] = (rgba[i] * 77 + rgba[i + 1] * 150 + rgba[i + 2] * 29) >> 8;
    }
    return inWorker<Face[]>({ kind: "faces", gray, width: canvas.width, height: canvas.height }, [gray.buffer]);
  },

  async renderCorrected(path, settings, size) {
    const { bytes } = await renderFile(item(path), settings, size);
    return new Blob([bytes as BlobPart], { type: "image/jpeg" });
  },

  async saveTarget(path): Promise<SaveTarget> {
    const it = item(path);
    const name = copyName(it.file.name);
    let copyExists = false;
    if (folder) {
      try {
        await folder.getFileHandle(name);
        copyExists = true;
      } catch {
        copyExists = false;
      }
    }
    return { copyName: name, copyExists, canOverwrite: !!(folder && it.handle && !isHeic(it.file.name)) };
  },

  async saveCorrected(path, settings, mode): Promise<SaveResult> {
    const it = item(path);
    const { bytes, heic } = await renderFile(it, settings);
    const name = mode === "overwrite" ? it.file.name : copyName(it.file.name);
    const file = new File([bytes as BlobPart], name, { type: heic ? "image/jpeg" : mimeOf(name) });

    if (folder) {
      const target = mode === "overwrite" && it.handle ? it.handle : await folder.getFileHandle(name, { create: true });
      const writable = await target.createWritable();
      await writable.write(file);
      await writable.close();
      return { path: name, images: await scanFolder(folder) };
    }

    // No folder: hand the file to the share sheet (iPhone: "Save Image" puts it into Photos) or
    // download it. Sharing needs a fresh user gesture, so ask first.
    if (navigator.canShare?.({ files: [file] })) {
      const answer = await dialogs.show(t("web.readyText", { name }), {
        title: t("web.readyTitle"),
        kind: "info",
        buttons: { yes: t("web.share"), no: t("web.download"), cancel: t("dialog.cancel") },
      });
      if (answer === "cancel") return { path: name, images: currentImages(), cancelled: true };
      if (answer === "yes") {
        try {
          await navigator.share({ files: [file] });
        } catch (e) {
          if ((e as Error).name === "AbortError") return { path: name, images: currentImages(), cancelled: true };
          download(file);
        }
      } else {
        download(file);
      }
    } else {
      download(file);
    }
    return { path: name, images: currentImages() };
  },

  message(text, options) {
    return dialogs.show(text, options);
  },

  onCloseRequested(guard) {
    // Browsers only allow their own generic warning.
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      if (guard.dirty()) e.preventDefault();
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  },
};
