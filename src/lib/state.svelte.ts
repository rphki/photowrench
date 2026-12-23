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

/** Central app state: opened folder, selection, view, unsaved changes. */
class AppState {
  folder = $state<string | null>(null);
  /** Picked images instead of a folder; `folder` is then a label with their number. */
  picked = $state(false);
  images = $state<ImageEntry[]>([]);
  directories = $state<Directory[]>([]);
  directoryIndex = $state<number | null>(null);
  selected = $state(0);
  view = $state<"browse" | "edit">("browse");
  /** Keep the originating view mounted, including unsaved edits. */
  viewer = $state(false);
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
      this.images = result.images;
      const index = result.images.findIndex((i) => i.path === entry.path);
      if (index >= 0) this.selected = index;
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

  async load(open: () => Promise<Opened | null>) {
    if (this.loading) return;
    this.loading = true;
    this.error = null;
    try {
      const opened = await open();
      if (!opened) return;
      this.folder = opened.folder;
      this.picked = opened.picked ?? false;
      this.images = opened.images;
      this.directories = opened.directories ?? [];
      this.directoryIndex = this.images.length || !this.directories.length ? null : 0;
      this.selected = 0;
      this.view = "browse";
      this.resetEdits();
      if (platform.remembersFolder) localStorage.setItem(LAST_FOLDER, opened.folder);
    } catch (e) {
      this.error = String(e);
    } finally {
      this.loading = false;
    }
  }

  /** Startup: opens images shared to the app (web), else the last folder (desktop). */
  async startup() {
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
