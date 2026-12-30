import { SvelteSet } from "svelte/reactivity";
import { imageSort, sortImages, storeSort, type ImageSort } from "./imageSort";
import { platform, type ImageEntry, type SaveMode } from "./api";
import type { ChangeResult, Directory, OnConflict, OpenMode, Opened, TransferMode } from "./platform/types";
import { t, tn } from "./i18n";
import { loadMarks, storeMarks } from "./marks";
import { folderName } from "./paths";
import { splitName } from "./numbering";
import { clearDisabledRecent, forgetFolder, rememberFolder } from "./recent";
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

/** The last move or renaming of several images, offered for undo. */
interface UndoOffer {
  text: string;
  folder: string;
  /** The marks before the change, given the marks after it. */
  marks: (names: string[]) => string[];
}

/** Central app state: opened folder, selection, view, unsaved changes. */
class AppState {
  folder = $state<string | null>(null);
  /** Picked images instead of a folder; `folder` is then a label with their number. */
  picked = $state(false);
  /** The images in the chosen order; only the marked ones with `onlyMarked`. */
  images = $state<ImageEntry[]>([]);
  /** All images in the chosen order. */
  #sorted = $state.raw<ImageEntry[]>([]);
  total = $derived(this.#sorted.length);
  /** Names of the marked images of the opened folder (desktop). */
  marked = new SvelteSet<string>();
  onlyMarked = $state(false);
  undoOffer = $state<UndoOffer | null>(null);
  /** The images being put in order for renaming (view "arrange"). */
  arranging = $state.raw<ImageEntry[]>([]);
  /** Their order was changed. */
  rearranged = $state(false);
  /** The start page covers the opened folder (desktop). */
  home = $state(false);
  /** The same images by name, as the platform lists them. */
  #listed: ImageEntry[] = [];
  sort = $state<ImageSort>(imageSort());
  directories = $state<Directory[]>([]);
  directoryIndex = $state<number | null>(null);
  selected = $state(0);
  view = $state<"browse" | "edit" | "arrange">("browse");
  /** Keep the originating view mounted, including unsaved edits. */
  viewer = $state(false);
  /** The About dialog is open. */
  about = $state(false);
  /** Closes the viewer and restores the window; set by the viewer while it is open. */
  closeViewer: (() => Promise<void>) | null = null;
  /** Path of the image whose name is being edited in the overview. */
  renaming = $state<string | null>(null);
  /** A change to files in progress. */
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
    if (this.view === "arrange" && this.rearranged) {
      const answer = await platform.message(t("arrange.discard"), {
        title: t("arrange.title"),
        kind: "warning",
        buttons: { yes: t("unsaved.discard"), no: t("dialog.cancel") },
      });
      return answer === "yes";
    }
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
      this.#sorted = images;
      this.images = images;
      this.#setMarks(platform.files ? loadMarks(opened.folder) : []);
      this.onlyMarked = false;
      this.home = false;
      this.directories = opened.directories ?? [];
      this.directoryIndex = this.images.length || !this.directories.length ? null : 0;
      this.selected = Math.max(0, images.findIndex((i) => i.path === opened.selected));
      this.view = "browse";
      this.resetEdits();
      if (platform.remembersFolder) {
        localStorage.setItem(LAST_FOLDER, opened.folder);
        void rememberFolder(opened.folder, opened.images);
      }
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
    this.#sorted = images;
    this.#setMarks([...this.marked]);
    this.#show(path);
  }

  #show(path?: string) {
    if (!this.marked.size) this.onlyMarked = false;
    const images = this.onlyMarked ? this.#sorted.filter((i) => this.marked.has(i.name)) : this.#sorted;
    this.images = images;
    const index = images.findIndex((i) => i.path === path);
    this.selected = index >= 0 ? index : Math.max(0, Math.min(this.selected, images.length - 1));
    if (!images.length) this.directoryIndex = this.directories.length ? (this.directoryIndex ?? 0) : null;
  }

  /** Shows the opened folder after a change. */
  async #apply({ listing }: ChangeResult, path?: string) {
    if (listing.folder !== this.folder) return;
    const directory = this.directories[this.directoryIndex ?? -1]?.path;
    this.directories = listing.directories;
    if (directory) this.directoryIndex = Math.max(0, listing.directories.findIndex((d) => d.path === directory));
    await this.#list(listing.images, path);
  }

  // --- Marks (desktop) ---

  /** Marks these names, as far as there are such images. */
  #setMarks(names: string[]) {
    const known = new Set(this.#listed.map((i) => i.name));
    this.marked.clear();
    for (const name of names) if (known.has(name)) this.marked.add(name);
  }

  #storeMarks() {
    if (this.folder) storeMarks(this.folder, [...this.marked]);
  }

  /** The marked images in the shown order. */
  markedImages(): ImageEntry[] {
    return this.#sorted.filter((i) => this.marked.has(i.name));
  }

  toggleMark(entry = this.current) {
    // Paging in the editor would lose its place if the filter dropped an image.
    if (!entry || !platform.files || this.view !== "browse") return;
    if (!this.marked.delete(entry.name)) this.marked.add(entry.name);
    this.#storeMarks();
    if (this.onlyMarked) this.#show(this.current?.path);
  }

  clearMarks() {
    this.marked.clear();
    this.#storeMarks();
    if (this.onlyMarked) this.#show(this.current?.path);
  }

  setOnlyMarked(only: boolean) {
    this.onlyMarked = only;
    this.#show(this.current?.path);
  }

  async setSort(sort: ImageSort) {
    this.sort = sort;
    storeSort(sort);
    await this.#list([...this.#listed], this.images[this.selected]?.path);
  }

  /** Runs a change to files, one at a time, and shows its error. Returns whether it worked. */
  async #change(title: string, action: () => Promise<boolean | void>): Promise<boolean> {
    // The editor may hold unsaved changes of the image.
    if (!platform.files || this.#changing || this.loading || this.view === "edit") return false;
    this.#changing = true;
    try {
      return (await action()) !== false;
    } catch (e) {
      await platform.message(e instanceof Error ? e.message : String(e), { title, kind: "error" });
      return false;
    } finally {
      this.#changing = false;
    }
  }

  /** Renames the selected image; `stem` is the name without the extension. */
  async rename(stem: string) {
    const entry = this.current;
    if (!entry) return;
    await this.#change(t("rename.failed"), async () => {
      const result = await platform.files!.rename(entry.path, stem);
      this.#listed = result.images;
      if (this.marked.has(entry.name)) {
        this.#setMarks([...this.marked, folderName(result.path)]);
        this.#storeMarks();
      }
      await this.#list(result.images, result.path);
    });
  }

  /** Moves the selected image to the trash and selects the next one. */
  async trash() {
    if (this.current) await this.#trash([this.current]);
  }

  async trashMarked() {
    const images = this.markedImages();
    if (images.length > 1) {
      const answer = await platform.message(tn("trash.confirm", images.length), {
        title: t("trash.confirmTitle"),
        kind: "warning",
        buttons: { yes: t("mark.trash"), no: t("dialog.cancel") },
      });
      if (answer !== "yes") return;
    }
    if (images.length) await this.#trash(images);
  }

  async #trash(images: ImageEntry[]) {
    await this.#change(t("trash.failed"), async () => {
      const current = this.current?.path;
      const result = await platform.files!.trash(images.map((i) => i.path));
      await this.#apply(result, current);
      this.#storeMarks();
      if (!this.images.length) await this.closeViewer?.();
      if (result.error) throw result.error;
      this.showNotice(
        images.length === 1 ? t("trash.done", { name: images[0].name }) : tn("trash.doneCount", images.length),
      );
    });
  }

  /** Moves or copies the marked images into a subfolder. Returns false if nothing was done. */
  async transfer(folder: string, mode: TransferMode): Promise<boolean> {
    const images = this.markedImages();
    const origin = this.folder;
    if (!images.length || !origin) return false;
    return this.#change(t("transfer.failed"), async () => {
      const run = (onConflict: OnConflict) =>
        platform.files!.transfer(images.map((i) => i.path), folder, mode, onConflict);
      let result = await run("ask");
      if (result.conflicts) {
        const answer = await platform.message(tn("transfer.conflict", result.conflicts, { folder }), {
          title: t("transfer.conflictTitle"),
          kind: "warning",
          buttons: { yes: t("transfer.keepBoth"), no: t("transfer.skip"), cancel: t("dialog.cancel") },
        });
        if (answer === "cancel") return false;
        result = await run(answer === "yes" ? "keepBoth" : "skip");
      }
      const done = result.done;
      for (const name of done) this.marked.delete(name);
      this.#storeMarks();
      await this.#apply(result, this.current?.path);
      if (!done.length) return true;
      const text = tn(mode === "move" ? "transfer.moved" : "transfer.copied", done.length, { folder });
      if (mode === "move") this.undoOffer = { text, folder: origin, marks: (names) => [...names, ...done] };
      else this.showNotice(text);
      return true;
    });
  }

  /** Opens the view for ordering and renaming all images or the marked ones. */
  arrange(which: "all" | "marked") {
    const images = which === "marked" ? this.markedImages() : this.#sorted;
    if (!platform.files || !images.length || this.view !== "browse" || this.#changing) return;
    this.arranging = images;
    this.rearranged = false;
    this.view = "arrange";
  }

  /** Names in the opened folder except `names`. */
  otherNames(names: Set<string>): string[] {
    return this.#listed.map((i) => i.name).filter((name) => !names.has(name));
  }

  async closeArrange() {
    if (await this.confirmDiscard()) this.view = "browse";
  }

  /** Renames `images`, then lists by name, which now is the chosen order. */
  async renameAll(images: ImageEntry[], stems: string[]) {
    const origin = this.folder;
    if (!origin) return;
    await this.#change(t("rename.failed"), async () => {
      const result = await platform.files!.renameAll(images.map((i) => i.path), stems);
      const names = new Map(images.map((i, n) => [i.name, stems[n] + i.name.slice(splitName(i.name)[0].length)]));
      const back = new Map([...names].map(([from, to]) => [to, from]));
      const marks = [...this.marked].map((name) => names.get(name) ?? name);
      this.#listed = result.listing.images;
      this.#setMarks(marks);
      this.#storeMarks();
      this.sort = { key: "name", descending: false };
      storeSort(this.sort);
      const first = result.listing.images.find((i) => i.name === names.get(images[0].name));
      this.directoryIndex = null;
      await this.#apply(result, first?.path);
      this.rearranged = false;
      this.view = "browse";
      this.undoOffer = {
        text: tn("arrange.done", images.length),
        folder: origin,
        marks: (current) => current.map((name) => back.get(name) ?? name),
      };
    });
  }

  /** Undoes the last move or renaming, also while another folder is open. */
  async undo() {
    const offer = this.undoOffer;
    if (!offer || this.view !== "browse") return;
    await this.#change(t("change.undoFailed"), async () => {
      const result = await platform.files!.undo();
      this.undoOffer = null;
      const marks = offer.marks(loadMarks(offer.folder));
      storeMarks(offer.folder, marks);
      if (offer.folder === this.folder) {
        this.#listed = result.listing.images;
        this.#setMarks(marks);
      }
      await this.#apply(result, this.current?.path);
      this.showNotice(t("change.undone"));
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
    clearDisabledRecent();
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
        forgetFolder(last);
      }
    }
  }

  select(index: number) {
    if (this.images.length === 0) return;
    this.directoryIndex = null;
    this.selected = Math.max(0, Math.min(this.images.length - 1, index));
  }

  openViewer() {
    if (platform.enterViewer && this.current && !this.loading && !this.saving && this.view !== "arrange" && !this.home) this.viewer = true;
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
