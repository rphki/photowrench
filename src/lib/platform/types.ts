/**
 * The platform layer: everything that differs between the desktop app (Tauri) and the web app.
 * `#platform` resolves to `tauri.ts` (default, see `imports` in package.json) or to `web.ts`
 * (web build, alias in vite.config.js). Components never import a platform directly; they use
 * `api.ts` and `correction.ts`, which call through this interface.
 */
import type { CorrectionMapping, CorrectionSettings, Face, GuideLine, PerspectiveSettings } from "../correction";

export interface ImageEntry {
  /** Unique id: the file path on the desktop, an id of the picked file in the browser. */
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

export interface SaveTarget {
  copyName: string;
  /** The copy already exists and would be replaced. */
  copyExists: boolean;
  /** Overwriting the original is possible (desktop, or a folder opened in a Chromium browser). */
  canOverwrite: boolean;
}

export type SaveMode = "overwrite" | "copy";

export interface SaveResult {
  /** Name or path of the written file. */
  path: string;
  /** The image list after saving (re-scanned folder where there is one). */
  images: ImageEntry[];
  /** The user cancelled at the last step (web share/download dialog); nothing was written. */
  cancelled?: boolean;
}

export interface Directory {
  path: string;
  name: string;
}

export interface Opened {
  /** Desktop only. The parent, when available, comes first. */
  directories?: Directory[];
  /** Folder path or display name ("3 images" for picked files). */
  folder: string;
  /** The list holds picked images; `folder` is a label with their number. */
  picked?: boolean;
  images: ImageEntry[];
  /** Path of the image that was opened together with its folder. */
  selected?: string | null;
}

/** Entries of the context menu of an image. */
export type ImageAction = "open" | "mark" | "rename" | "trash";

/** A starting point of the folder tree; `kind` stands for a folder with a translated name. */
export interface TreeRoot extends Directory {
  kind: "pictures" | "desktop" | "downloads" | null;
}

export interface ChangeResult {
  /** The opened folder afterwards. */
  listing: { folder: string; directories: Directory[]; images: ImageEntry[] };
  /** Names, before the change, of the images it was done for. */
  done: string[];
  /** Nothing was changed, as this many names are taken in the subfolder (`onConflict: "ask"`). */
  conflicts: number;
  /** Why it stopped early. */
  error: string | null;
}

export type TransferMode = "move" | "copy";
/** Existing files are never replaced: ask, add a number to the new file, or leave the image out. */
export type OnConflict = "ask" | "keepBoth" | "skip";

/** File actions in the opened folder. */
export interface FileActions {
  /** Shows the native context menu of an image; the choice arrives at `onAction`. */
  popupMenu(marked: boolean): Promise<void>;
  onAction(listener: (action: ImageAction) => void): () => void;
  /** `stem` is the new name without the extension. */
  rename(path: string, stem: string): Promise<SaveResult>;
  /** Renames many images, all or none; `stems` in the order of `paths`. */
  renameAll(paths: string[], stems: string[]): Promise<ChangeResult>;
  trash(paths: string[]): Promise<ChangeResult>;
  /** Moves or copies images into the subfolder `folder` of the opened one, all or none. */
  transfer(paths: string[], folder: string, mode: TransferMode, onConflict: OnConflict): Promise<ChangeResult>;
  /** Undoes the last `transfer` with "move" or `renameAll`. */
  undo(): Promise<ChangeResult>;
  treeRoots(): Promise<TreeRoot[]>;
  subfolders(path: string): Promise<Directory[]>;
  /** EXIF dates taken ("2024-07-14 18:03:12"), in the order of `paths`. */
  datesTaken(paths: string[]): Promise<(string | null)[]>;
}

/** "folder": all images of a folder; "images": single files from a picker (phones). */
export type OpenMode = "folder" | "images";

export interface MessageOptions {
  title: string;
  kind: "info" | "warning" | "error";
  /** Button labels; without `no` and `cancel` the dialog has one button. */
  buttons?: { yes: string; no?: string; cancel?: string };
}

export type MessageAnswer = "yes" | "no" | "cancel";

export type ZoomAction = "in" | "out" | "actual" | "fit";

export interface Platform {
  readonly kind: "desktop" | "web";
  /** Desktop photo viewer. Returns a callback restoring the previous window state. */
  enterViewer: ((onZoom: (action: ZoomAction) => void) => Promise<() => Promise<void>>) | null;
  popupZoomMenu: (() => Promise<void>) | null;
  /**
   * Web app: calls `listener` when a newer version is ready, with a function that reloads into it.
   * Returns a function to unsubscribe.
   */
  onUpdateReady: ((listener: (reload: () => void) => void) => () => void) | null;
  version(): Promise<string>;
  /** Desktop: calls `listener` for the menu item *About PhotoWrench*. Returns a function to unsubscribe. */
  onAbout: ((listener: () => void) => () => void) | null;
  /** Language detected by the platform or chosen in the app, if there is one. */
  uiLanguage(): Promise<string | undefined>;
  /** Web app: keeps the language chosen in the app. The desktop app always follows the system. */
  rememberLanguage: ((lang: string) => void) | null;

  /** Ways to open images on this platform, in the order the UI offers them. */
  readonly openModes: OpenMode[];
  /** Lets the user pick a folder or images. `null` if cancelled. */
  choose(mode: OpenMode, currentFolder: string | null): Promise<Opened | null>;
  /** Opens a folder, or an image with its folder, by path; `null` where that is not possible. */
  reopen(folder: string): Promise<Opened | null>;
  /** Whether `reopen` can work, i.e. the last folder is worth remembering. */
  readonly remembersFolder: boolean;
  /** Images handed to the app when it started (web app: Android share sheet), else `null`. */
  sharedImages(): Promise<Opened | null>;
  /** Images opened from the system's file manager (desktop). `take` returns a waiting path once. */
  readonly openRequests: { take(): Promise<string | null>; onRequest(listener: () => void): () => void } | null;
  /** File actions, folder tree and dates for sorting; also stands for the desktop layout. */
  readonly files: FileActions | null;

  imageInfo(path: string): Promise<ImageInfo>;
  /**
   * URL of the image with an edge length of at most `size` px (0 = full size). May be "" while
   * the browser still prepares it; the value is reactive, so the UI updates when it is ready.
   */
  imageUrl(entry: ImageEntry, size: number): string;

  correctionMapping(settings: CorrectionSettings, width: number, height: number): Promise<CorrectionMapping>;
  solvePerspective(
    lines: GuideLine[],
    width: number,
    height: number,
    settings: CorrectionSettings,
  ): Promise<PerspectiveSettings>;
  /** Face ellipses for Center Bloat Correction. */
  detectFaces(path: string): Promise<Face[]>;
  /** Corrected image as JPEG, computed on the CPU (preview fallback without WebGL2). */
  renderCorrected(path: string, settings: CorrectionSettings, size: number): Promise<Blob>;

  saveTarget(path: string): Promise<SaveTarget>;
  saveCorrected(path: string, settings: CorrectionSettings, mode: SaveMode): Promise<SaveResult>;

  /** Dialog with up to three buttons. */
  message(text: string, options: MessageOptions): Promise<MessageAnswer>;
  /**
   * Protects unsaved changes when the window or tab closes: the desktop app asks with
   * `confirm` (false keeps the window open), browsers only show their own warning when `dirty`.
   */
  onCloseRequested(guard: { dirty: () => boolean; confirm: () => Promise<boolean> }): () => void;
}
