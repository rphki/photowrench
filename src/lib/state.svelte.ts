import { message, open } from "@tauri-apps/plugin-dialog";
import { openFolder, saveTarget, type ImageEntry, type SaveMode } from "./api";
import { defaultVolume, sanitized, saveCorrected, volumeKey, type VolumeSettings } from "./volume";

const LAST_FOLDER = "photowrench.lastFolder";

/** Zentraler Zustand der App: geöffneter Ordner, Auswahl, Ansicht, ungesicherte Änderungen. */
class AppState {
  folder = $state<string | null>(null);
  images = $state<ImageEntry[]>([]);
  selected = $state(0);
  view = $state<"browse" | "edit">("browse");
  /** Einstellungen der Volume-Deformation für das geöffnete Bild. */
  volume = $state<VolumeSettings>(defaultVolume());
  /** Vergleich: true zeigt das Original statt der Korrektur. */
  showOriginal = $state(false);
  /** Einstellungen, mit denen das geöffnete Bild zuletzt als Kopie gespeichert wurde. */
  savedKey = $state<string | null>(null);
  /** True, sobald das geöffnete Bild Änderungen hat, die noch nicht gespeichert sind. */
  dirty = $derived(this.volume.mode !== "off" && volumeKey(this.volume) !== this.savedKey);
  /** Speichern läuft; solange wird nicht geblättert. */
  saving = $state(false);
  /** Kurze Rückmeldung nach dem Speichern. */
  notice = $state<string | null>(null);
  #noticeTimer: ReturnType<typeof setTimeout> | undefined;
  error = $state<string | null>(null);
  loading = $state(false);

  current = $derived<ImageEntry | undefined>(this.images[this.selected]);

  /**
   * Fragt bei ungesicherten Änderungen nach: speichern, verwerfen oder abbrechen.
   * Liefert true, wenn weitergemacht werden darf.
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
   * Speichert das geöffnete Bild mit der Korrektur in voller Auflösung, nach Rückfrage:
   * Kopie mit Endung „_corr“ oder Original überschreiben. Liefert true, wenn gespeichert wurde.
   */
  async save(): Promise<boolean> {
    const entry = this.current;
    if (!entry || this.saving || this.volume.mode === "off") return false;
    const settings = sanitized($state.snapshot(this.volume));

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
        // Die Datei enthält jetzt die Korrektur; sie noch einmal anzuwenden wäre doppelt.
        this.resetEdits();
      } else {
        this.savedKey = volumeKey(settings);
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
      this.resetEdits();
      this.view = "edit";
    }
  }

  /** Verwirft alle Korrekturen des geöffneten Bildes (die Brennweite bleibt). */
  resetEdits() {
    this.volume = { ...defaultVolume(), focalLength35mm: this.volume.focalLength35mm };
    this.showOriginal = false;
    this.savedKey = null;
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
    this.resetEdits();
    this.selected = next;
  }
}

export const app = new AppState();

/** Liest eine Zahl aus localStorage, mit Rückfallwert. */
export function storedNumber(key: string, fallback: number): number {
  const v = Number(localStorage.getItem(key));
  return Number.isFinite(v) && v > 0 ? v : fallback;
}
