import { message, open } from "@tauri-apps/plugin-dialog";
import { openFolder, saveTarget, type ImageEntry, type SaveMode } from "./api";
import { defaultEdgeStretch, sanitized, saveCorrected, edgeStretchKey, type EdgeStretchSettings } from "./edgeStretch";

const LAST_FOLDER = "photowrench.lastFolder";

/** Central app state: opened folder, selection, view, unsaved changes. */
class AppState {
  folder = $state<string | null>(null);
  images = $state<ImageEntry[]>([]);
  selected = $state(0);
  view = $state<"browse" | "edit">("browse");
  /** Edge Stretch Correction settings for the opened image. */
  edgeStretch = $state<EdgeStretchSettings>(defaultEdgeStretch());
  /** Comparison: true shows the original instead of the correction. */
  showOriginal = $state(false);
  /** Settings with which the opened image was last saved as a copy. */
  savedKey = $state<string | null>(null);
  /** True as soon as the opened image has changes that are not saved yet. */
  dirty = $derived(this.edgeStretch.mode !== "off" && edgeStretchKey(this.edgeStretch) !== this.savedKey);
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
    const answer = await message("Das aktuelle Bild hat ungesicherte Änderungen.", {
      title: "Ungesicherte Änderungen",
      kind: "warning",
      buttons: { yes: "Speichern …", no: "Verwerfen", cancel: "Abbrechen" },
    });
    if (answer === "Speichern …" || answer === "Yes") return this.save();
    if (answer === "Verwerfen" || answer === "No") {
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
    if (!entry || this.saving || this.edgeStretch.mode === "off") return false;
    const settings = sanitized($state.snapshot(this.edgeStretch));

    let mode: SaveMode;
    try {
      const target = await saveTarget(entry.path);
      const copyLabel = "Kopie speichern";
      const overwriteLabel = "Original überschreiben";
      const answer = await message(
        `Wie soll „${entry.name}“ gespeichert werden?\n\n` +
          `Kopie: „${target.copyName}“${target.copyExists ? " (gibt es schon und wird ersetzt)" : ""}\n` +
          "Überschreiben: Das Original wird ersetzt und lässt sich nicht wiederherstellen.",
        {
          title: "Bild speichern",
          kind: "info",
          buttons: { yes: copyLabel, no: overwriteLabel, cancel: "Abbrechen" },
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
        this.savedKey = edgeStretchKey(settings);
      }
      this.showNotice(`Gespeichert: ${result.path.split(/[\\/]/).pop()}`);
      return true;
    } catch (e) {
      await message(String(e), { title: "Speichern fehlgeschlagen", kind: "error" });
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
    this.edgeStretch = { ...defaultEdgeStretch(), focalLength35mm: this.edgeStretch.focalLength35mm };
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
