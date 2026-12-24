/** Desktop platform: Tauri commands, the `pwimg://` protocol and native dialogs. */
import { getName, getVersion } from "@tauri-apps/api/app";
import { convertFileSrc, invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { getCurrentWebview } from "@tauri-apps/api/webview";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { message, open } from "@tauri-apps/plugin-dialog";
import type { CorrectionMapping, CorrectionSettings, Face, GuideLine, PerspectiveSettings } from "../correction";
import type { ChangeResult, Directory, ImageAction, ImageInfo, MessageAnswer, MessageOptions, Opened, Platform, SaveMode, SaveResult, SaveTarget, TreeRoot, ZoomAction } from "./types";

async function openFolder(path: string): Promise<Opened> {
  return invoke<Opened>("open_folder", { path });
}

/** Tauri event listener as a function that returns its own cleanup. */
function subscribe<T>(event: string, listener: (payload: T) => void): () => void {
  const unlisten = listen<T>(event, (e) => listener(e.payload));
  return () => void unlisten.then((f) => f());
}

export const platform: Platform = {
  kind: "desktop",
  onUpdateReady: null,
  remembersFolder: true,

  about: {
    info: async () => ({ name: await getName(), version: await getVersion() }),
    close: () => getCurrentWindow().close(),
  },

  async enterViewer(onZoom) {
    const win = getCurrentWindow();
    const alreadyFull = await win.isFullscreen();
    const webview = getCurrentWebview();
    async function switchMode(fullscreen: boolean) {
      if (!alreadyFull) await win.setSimpleFullscreen(fullscreen);
      // Changing the macOS window style can move first responder away from WKWebView.
      await webview.setFocus().catch(console.error);
    }
    await switchMode(true);
    const unlisten = await listen<ZoomAction>("viewer-zoom", (event) => onZoom(event.payload)).catch(console.error);
    await invoke("enable_zoom_menu", { enabled: true }).catch(console.error);
    return async () => {
      unlisten?.();
      await invoke("enable_zoom_menu", { enabled: false }).catch(console.error);
      await switchMode(false);
    };
  },
  popupZoomMenu: () => invoke<void>("popup_zoom_menu"),

  openModes: ["folder"],

  async uiLanguage() {
    return invoke<string>("ui_language");
  },

  async choose(_mode, currentFolder) {
    const picked = await open({ directory: true, multiple: false, defaultPath: currentFolder ?? undefined });
    return typeof picked === "string" ? openFolder(picked) : null;
  },

  reopen: openFolder,

  async sharedImages() {
    return null;
  },

  openRequests: {
    take: () => invoke<string | null>("take_open_request"),
    onRequest: (listener) => subscribe("open-request", listener),
  },

  files: {
    popupMenu: (marked) => invoke<void>("popup_image_menu", { marked }),
    onAction: (listener) => subscribe<ImageAction>("image-action", listener),
    rename: (path, stem) => invoke<SaveResult>("rename_image", { path, stem }),
    renameAll: (paths, stems) => invoke<ChangeResult>("rename_images", { paths, stems }),
    trash: (paths) => invoke<ChangeResult>("trash_images", { paths }),
    transfer: (paths, folder, mode, onConflict) =>
      invoke<ChangeResult>("transfer_images", { paths, folder, mode, onConflict }),
    undo: () => invoke<ChangeResult>("undo_change"),
    treeRoots: () => invoke<TreeRoot[]>("tree_roots"),
    subfolders: (path) => invoke<Directory[]>("subfolders", { path }),
    datesTaken: (paths) => invoke<(string | null)[]>("dates_taken", { paths }),
  },

  imageInfo(path) {
    return invoke<ImageInfo>("image_info", { path });
  },

  imageUrl(entry, size) {
    // modified is appended so the webview cache reloads after a change.
    return `${convertFileSrc(entry.path, "pwimg")}?s=${size}&m=${entry.modified}`;
  },

  correctionMapping(settings, width, height) {
    return invoke<CorrectionMapping>("correction_mapping", { settings, width, height });
  },

  solvePerspective(lines: GuideLine[], width: number, height: number, settings: CorrectionSettings) {
    return invoke<PerspectiveSettings>("solve_perspective", { lines, width, height, settings });
  },

  detectFaces(path) {
    return invoke<Face[]>("detect_faces", { path });
  },

  async renderCorrected(path, settings, size) {
    const data = await invoke<ArrayBuffer>("render_corrected", { path, settings, size });
    return new Blob([data], { type: "image/jpeg" });
  },

  async saveTarget(path) {
    const target = await invoke<Omit<SaveTarget, "canOverwrite">>("save_target", { path });
    return { ...target, canOverwrite: true };
  },

  saveCorrected(path: string, settings: CorrectionSettings, mode: SaveMode) {
    return invoke<SaveResult>("save_corrected", { path, settings, mode });
  },

  async message(text: string, options: MessageOptions): Promise<MessageAnswer> {
    const { yes, no, cancel } = options.buttons ?? { yes: "OK" };
    const answer = await message(text, {
      title: options.title,
      kind: options.kind,
      buttons: no && cancel ? { yes, no, cancel } : no ? { ok: yes, cancel: no } : { ok: yes },
    });
    // Depending on the platform, the result is the label or the button's role.
    if (answer === yes || answer === "Yes" || answer === "Ok") return "yes";
    if (no && (answer === no || (cancel && answer === "No"))) return "no";
    return "cancel";
  },

  onCloseRequested(guard) {
    const unlisten = getCurrentWindow().onCloseRequested(async (event) => {
      if (!(await guard.confirm())) event.preventDefault();
    });
    return () => void unlisten.then((f) => f());
  },
};
