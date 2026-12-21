import { message, open } from "@tauri-apps/plugin-dialog";
import { openFolder, saveTarget, type ImageEntry, type SaveMode } from "./api";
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

const LAST_FOLDER = "photowrench.lastFolder";

/** Central app state: opened folder, selection, view, unsaved changes. */
class AppState {
  folder = $state<string | null>(null);
  images = $state<ImageEntry[]>([]);
  selected = $state(0);
  view = $state<"browse" | "edit">("browse");
  /** Correction settings for the opened image. */
  settings = $state<CorrectionSettings>(defaultSettings());
  /** Perspective guide lines of the opened image (preview pixel coordinates), kept in memory only. */
  lines = $state<GuideLine[]>([]);
  /** False once a perspective slider was moved by hand after the lines were applied. */
  linesApplied = $state(true);
  /** Guide line drawing mode; while set, the editor shows the uncorrected image with the lines. */
  lineMode = $state<LineKind | null>(null);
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

  current = $derived<ImageEntry | undefined>(this.images[this.selected]);

  /**
   * Asks about unsaved changes: save, discard or cancel.
   * Returns true if it is OK to continue.
   */
  async confirmDiscard(): Promise<boolean> {
    if (this.saving) return false;
    if (!this.dirty) return true;
    const saveLabel = t("unsaved.save");
    const discardLabel = t("unsaved.discard");
    const answer = await message(t("unsaved.message"), {
      title: t("unsaved.title"),
      kind: "warning",
      buttons: { yes: saveLabel, no: discardLabel, cancel: t("dialog.cancel") },
    });
    if (answer === saveLabel || answer === "Yes") return this.save();
    if (answer === discardLabel || answer === "No") {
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
      const target = await saveTarget(entry.path);
      const copyLabel = t("save.copy");
      const overwriteLabel = t("save.overwrite");
      const copyLine = t("save.copyLine", { copyName: target.copyName });
      const answer = await message(
        `${t("save.question", { name: entry.name })}\n\n` +
          `${target.copyExists ? `${copyLine} ${t("save.copyExists")}` : copyLine}\n` +
          t("save.overwriteLine"),
        {
          title: t("save.title"),
          kind: "info",
          buttons: { yes: copyLabel, no: overwriteLabel, cancel: t("dialog.cancel") },
        },
      );
      if (answer === copyLabel || answer === "Yes") mode = "copy";
      else if (answer === overwriteLabel || answer === "No") mode = "overwrite";
      else return false;
    } catch (e) {
      this.error = String(e);
      return false;
    }

    this.saving = true;
    try {
      const result = await saveCorrected(entry.path, settings, mode);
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
      await message(String(e), { title: t("save.failed"), kind: "error" });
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

  async chooseFolder() {
    if (!(await this.confirmDiscard())) return;
    const picked = await open({ directory: true, multiple: false, defaultPath: this.folder ?? undefined });
    if (typeof picked === "string") await this.load(picked);
  }

  async load(path: string) {
    this.loading = true;
    this.error = null;
    try {
      const images = await openFolder(path);
      this.folder = path;
      this.images = images;
      this.selected = 0;
      this.view = "browse";
      this.resetEdits();
      localStorage.setItem(LAST_FOLDER, path);
    } catch (e) {
      this.error = String(e);
    } finally {
      this.loading = false;
    }
  }

  async restoreLastFolder() {
    const last = localStorage.getItem(LAST_FOLDER);
    if (last) {
      await this.load(last);
      if (this.error) {
        // Folder no longer exists: silently go back to the start screen.
        this.error = null;
        localStorage.removeItem(LAST_FOLDER);
      }
    }
  }

  select(index: number) {
    if (this.images.length === 0) return;
    this.selected = Math.max(0, Math.min(this.images.length - 1, index));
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
