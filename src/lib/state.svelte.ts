import { ask, open } from "@tauri-apps/plugin-dialog";
import { openFolder, type ImageEntry } from "./api";

const LAST_FOLDER = "photowrench.lastFolder";

/** Zentraler Zustand der App: geöffneter Ordner, Auswahl, Ansicht, ungesicherte Änderungen. */
class AppState {
  folder = $state<string | null>(null);
  images = $state<ImageEntry[]>([]);
  selected = $state(0);
  view = $state<"browse" | "edit">("browse");
  /** True, sobald das geöffnete Bild Änderungen hat, die noch nicht gespeichert sind. */
  dirty = $state(false);
  error = $state<string | null>(null);
  loading = $state(false);

  current = $derived<ImageEntry | undefined>(this.images[this.selected]);

  /** Fragt nach, ob ungesicherte Änderungen verworfen werden dürfen. */
  async confirmDiscard(): Promise<boolean> {
    if (!this.dirty) return true;
    const discard = await ask(
      "Das aktuelle Bild hat ungesicherte Änderungen. Möchtest du sie verwerfen?",
      { title: "Ungesicherte Änderungen", kind: "warning", okLabel: "Verwerfen", cancelLabel: "Abbrechen" },
    );
    if (discard) this.dirty = false;
    return discard;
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
      this.dirty = false;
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
        // Ordner existiert nicht mehr: still zurück zum Startbildschirm.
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
      this.dirty = false;
      this.view = "edit";
    }
  }

  async closeEditor() {
    if (!(await this.confirmDiscard())) return;
    this.view = "browse";
  }

  /** Blättert im Editor um `delta` Bilder weiter, mit Rückfrage bei ungesicherten Änderungen. */
  async step(delta: number) {
    const next = this.selected + delta;
    if (next < 0 || next >= this.images.length) return;
    if (!(await this.confirmDiscard())) return;
    this.selected = next;
  }
}

export const app = new AppState();

/** Liest eine Zahl aus localStorage, mit Rückfallwert. */
export function storedNumber(key: string, fallback: number): number {
  const v = Number(localStorage.getItem(key));
  return Number.isFinite(v) && v > 0 ? v : fallback;
}
