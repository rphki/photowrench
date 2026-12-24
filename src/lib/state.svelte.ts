import { imageSort, sortImages, storeSort, type ImageSort } from "./imageSort";
import { platform, type ImageEntry, type SaveMode } from "./api";
import type { Directory, OpenMode, Opened } from "./platform/types";
import { t } from "./i18n";
import {
  correctionKey,
  defaultSettings,
  isActive,
  sanitized,
  saveCorrected,
  type CorrectionSettings,
  type GuideLine,
  type LineKind,
} from "./correction";

/** Touch screen without a mouse (phones, tablets): tap opens, hold compares, swipe pages. */
export const touchScreen = typeof matchMedia === "function" && matchMedia("(hover: none) and (pointer: coarse)").matches;

const LAST_FOLDER = "photowrench.lastFolder";

const mac = typeof navigator === "object" && navigator.platform.startsWith("Mac");

/** ⌘⌫ on macOS and the Delete key everywhere. Shift+Delete deletes for good elsewhere, so not that. */
export function isTrashKey(e: KeyboardEvent): boolean {
  if (!platform.files || e.shiftKey || e.altKey || e.ctrlKey) return false;
  return mac && e.metaKey ? e.key === "Backspace" : e.key === "Delete" && !e.metaKey;
}

/** Central app state: opened folder, selection, view, unsaved changes. */
class AppState {
  folder = $state<string | null>(null);
  /** Picked images instead of a folder; `folder` is then a label with their number. */
  picked = $state(false);
  /** The images in the chosen order. */
  images = $state<ImageEntry[]>([]);
  /** The same images by name, as the platform lists them. */
  #listed: ImageEntry[] = [];
  sort = $state<ImageSort>(imageSort());
  directories = $state<Directory[]>([]);
  directoryIndex = $state<number | null>(null);
  selected = $state(0);
  view = $state<"browse" | "edit">("browse");
  /** Keep the originating view mounted, including unsaved edits. */
  viewer = $state(false);
  /** Closes the viewer and restores the window; set by the viewer while it is open. */
  closeViewer: (() => Promise<void>) | null = null;
  /** Path of the image whose name is being edited in the overview. */
  renaming = $state<string | null>(null);
  /** Renaming or trashing in progress. */
  #changing = false;
  /** Path the system asked to open; waits while the app is busy. */
  request = $state<string | null>(null);
  #handlingRequest = false;
  /** Correction settings for the opened image. */
  settings = $state<CorrectionSettings>(defaultSettings());
  /** Perspective guide lines of the opened image (preview pixel coordinates), kept in memory only. */
  lines = $state<GuideLine[]>([]);
  /** False once a perspective slider was moved by hand after the lines were applied. */
  linesApplied = $state(true);
  /** Guide line drawing mode; while set, the editor shows the uncorrected image with the lines. */
  lineMode = $state<LineKind | null>(null);
  /** Face editing mode of Center Bloat Correction (uncorrected image with the face ellipses). */
  faceMode = $state(false);
  /** Face detection ran for the opened image (it runs once, when the correction is switched on). */
  facesDetected = $state(false);
  /** True if any correction changes the opened image. */
  active = $derived(isActive(this.settings));
  /** Comparison: true shows the original instead of the correction. */
  showOriginal = $state(false);
  /** Settings with which the opened image was last saved as a copy. */
  savedKey = $state<string | null>(null);
  /** True as soon as the opened image has changes that are not saved yet. */
  dirty = $derived(this.active && correctionKey(this.settings) !== this.savedKey);
  /** Saving in progress; no paging meanwhile. */
  saving = $state(false);
  /** Short feedback after saving. */
  notice = $state<string | null>(null);
  #noticeTimer: ReturnType<typeof setTimeout> | undefined;
  error = $state<string | null>(null);
  loading = $state(false);

  current = $derived<ImageEntry | undefined>(this.directoryIndex === null ? this.images[this.selected] : undefined);

  /**
   * Asks about unsaved changes: save, discard or cancel.
   * Returns true if it is OK to continue.
   */
  async confirmDiscard(): Promise<boolean> {
    if (this.saving) return false;
    if (!this.dirty) return true;
    const answer = await platform.message(t("unsaved.message"), {
      title: t("unsaved.title"),
      kind: "warning",
      buttons: { yes: t("unsaved.save"), no: t("unsaved.discard"), cancel: t("dialog.cancel") },
    });
    if (answer === "yes") return this.save();
    if (answer === "no") {
      this.resetEdits();
      return true;
    }
    return false;
  }

  /**
   * Saves the opened image with the correction at full resolution, after asking:
   * copy with suffix "_corr" or overwrite the original. Returns true if it was saved.
   */
  async save(): Promise<boolean> {
    const entry = this.current;
    if (!entry || this.saving || !this.active) return false;
    const settings = sanitized($state.snapshot(this.settings));

    let mode: SaveMode;
    try {
      const target = await platform.saveTarget(entry.path);
      const copyLine = t("save.copyLine", { copyName: target.copyName });
      const lines = [
        t("save.question", { name: entry.name }),
        "",
        target.copyExists ? `${copyLine} ${t("save.copyExists")}` : copyLine,
      ];
      if (target.canOverwrite) lines.push(t("save.overwriteLine"));
      const answer = await platform.message(lines.join("\n"), {
        title: t("save.title"),
        kind: "info",
        buttons: target.canOverwrite
          ? { yes: t("save.copy"), no: t("save.overwrite"), cancel: t("dialog.cancel") }
          : { yes: t("save.copy"), no: t("dialog.cancel") },
      });
      if (answer === "yes") mode = "copy";
      else if (answer === "no" && target.canOverwrite) mode = "overwrite";
      else return false;
    } catch (e) {
      this.error = String(e);
      return false;
    }

    this.saving = true;
    try {
      const result = await saveCorrected(entry.path, settings, mode);
      if (result.cancelled) return false;
      await this.#list(result.images, entry.path);
      if (mode === "overwrite") {
        // The file now contains the correction; applying it again would double it.
        this.resetEdits();
      } else {
        this.savedKey = correctionKey(settings);
      }
      this.showNotice(t("save.done", { name: result.path.split(/[\\/]/).pop() ?? result.path }));
      return true;
    } catch (e) {
      await platform.message(e instanceof Error ? e.message : String(e), { title: t("save.failed"), kind: "error" });
      return false;
    } finally {
      this.saving = false;
    }
  }

  showNotice(text: string) {
    this.notice = text;
    clearTimeout(this.#noticeTimer);
    this.#noticeTimer = setTimeout(() => (this.notice = null), 3000);
  }

  /** Lets the user open a folder or pick images (`mode`: see `platform.openModes`). */
  async chooseFolder(mode: OpenMode = platform.openModes[0]) {
    if (this.loading || !(await this.confirmDiscard())) return;
    await this.load(() => platform.choose(mode, this.folder));
  }

  /** Returns what was opened, `null` if nothing was. */
  async load(open: () => Promise<Opened | null>): Promise<Opened | null> {
    if (this.loading) return null;
    this.loading = true;
    this.error = null;
    try {
      const opened = await open();
      if (!opened) return null;
      const images = await sortImages(opened.images, this.sort);
      this.folder = opened.folder;
      this.picked = opened.picked ?? false;
      this.renaming = null;
      this.#listed = opened.images;
      this.images = images;
      this.directories = opened.directories ?? [];
      this.directoryIndex = this.images.length || !this.directories.length ? null : 0;
      this.selected = Math.max(0, images.findIndex((i) => i.path === opened.selected));
      this.view = "browse";
      this.resetEdits();
      if (platform.remembersFolder) localStorage.setItem(LAST_FOLDER, opened.folder);
      return opened;
    } catch (e) {
      this.error = String(e);
      return null;
    } finally {
      this.loading = false;
    }
  }

  /** Shows a changed image list and keeps `path` selected, or else the position. */
  async #list(listed: ImageEntry[], path?: string) {
    this.#listed = listed;
    const images = await sortImages(listed, this.sort);
    // A newer list or order replaced this one meanwhile.
    if (this.#listed !== listed) return;
    this.images = images;
    const index = images.findIndex((i) => i.path === path);
    this.selected = index >= 0 ? index : Math.max(0, Math.min(this.selected, images.length - 1));
  }

  async setSort(sort: ImageSort) {
    this.sort = sort;
    storeSort(sort);
    await this.#list([...this.#listed], this.images[this.selected]?.path);
  }

  /** Runs a file action on the selected image, one at a time, and shows its error. */
  async #change(title: string, action: (entry: ImageEntry) => Promise<void>) {
    const entry = this.current;
    // The editor may hold unsaved changes of the image.
    if (!entry || !platform.files || this.#changing || this.loading || this.view !== "browse") return;
    this.#changing = true;
    try {
      await action(entry);
    } catch (e) {
      await platform.message(e instanceof Error ? e.message : String(e), { title, kind: "error" });
    } finally {
      this.#changing = false;
    }
  }

  /** Renames the selected image; `stem` is the name without the extension. */
  async rename(stem: string) {
    await this.#change(t("rename.failed"), async (entry) => {
      const result = await platform.files!.rename(entry.path, stem);
      await this.#list(result.images, result.path);
    });
  }

  /** Moves the selected image to the trash and selects the next one. */
  async trash() {
    await this.#change(t("trash.failed"), async (entry) => {
      const result = await platform.files!.trash(entry.path);
      await this.#list(result.images);
      if (!this.images.length) {
        this.directoryIndex = this.directories.length ? 0 : null;
        await this.closeViewer?.();
      }
      this.showNotice(t("trash.done", { name: entry.name }));
    });
  }

  /** Opens the image the system asked for in the editor, with its folder for paging. */
  async handleRequest() {
    const path = this.request;
    if (!path || this.#handlingRequest || this.loading || this.saving) return;
    this.#handlingRequest = true;
    this.request = null;
    try {
      await this.closeViewer?.();
      if (!(await this.confirmDiscard())) return;
      const opened = await this.load(() => platform.reopen(path));
      if (opened?.selected && this.current?.path === opened.selected) this.openEditor();
      if (this.error) {
        const error = this.error;
        this.error = null;
        await platform.message(error, { kind: "error", title: t("menu.imageOpen") });
      }
    } finally {
      this.#handlingRequest = false;
    }
    // Another request may have arrived meanwhile.
    if (this.request) await this.handleRequest();
  }

  /** Takes a path the system asked for; `handleRequest` opens it. */
  async takeRequest() {
    const path = await platform.openRequests?.take().catch(() => null);
    if (path) this.request = path;
  }

  /** Startup: opens an image from the file manager or images shared to the app (web), else the last folder (desktop). */
  async startup() {
    await this.takeRequest();
    if (this.request) {
      await this.handleRequest();
      if (this.folder) return;
    }
    const shared = await platform.sharedImages().catch(() => null);
    if (shared) {
      await this.load(async () => shared);
      if (this.images.length === 1) this.openEditor(0);
      return;
    }
    const last = platform.remembersFolder ? localStorage.getItem(LAST_FOLDER) : null;
    if (last) {
      await this.load(() => platform.reopen(last));
      if (this.error) {
        // Folder no longer exists: silently go back to the start screen.
        this.error = null;
        localStorage.removeItem(LAST_FOLDER);
      }
    }
  }

  select(index: number) {
    if (this.images.length === 0) return;
    this.directoryIndex = null;
    this.selected = Math.max(0, Math.min(this.images.length - 1, index));
  }

  openViewer() {
    if (platform.enterViewer && this.current && !this.loading && !this.saving) this.viewer = true;
  }

  openEditor(index = this.selected) {
    this.select(index);
    if (this.current) {
      this.resetEdits();
      this.view = "edit";
    }
  }

  /** Discards all corrections of the opened image (the focal length stays). */
  resetEdits() {
    this.settings = defaultSettings(this.settings.focalLength35mm);
    this.lines = [];
    this.linesApplied = true;
    this.lineMode = null;
    this.faceMode = false;
    this.facesDetected = false;
    this.showOriginal = false;
    this.savedKey = null;
  }

  async closeEditor() {
    if (!(await this.confirmDiscard())) return;
    this.view = "browse";
  }

  /** Pages `delta` images forward in the editor, asking about unsaved changes. */
  async step(delta: number) {
    const next = this.selected + delta;
    if (next < 0 || next >= this.images.length) return;
    if (!(await this.confirmDiscard())) return;
    this.resetEdits();
    this.selected = next;
  }
}

export const app = new AppState();

/** Reads a number from localStorage, with a fallback value. */
export function storedNumber(key: string, fallback: number): number {
  const v = Number(localStorage.getItem(key));
  return Number.isFinite(v) && v > 0 ? v : fallback;
}
