/** Folder paths as the desktop backend reports them: canonical, on Windows with the prefix `\\?\`. */
import type { Directory } from "./platform/types";

const separator = (path: string) => (path.includes("\\") ? "\\" : "/");

export function folderName(path: string): string {
  return path.split(/[\\/]/).filter(Boolean).pop() ?? path;
}

/** `folder` is `parent` or somewhere below it. */
export function isWithin(folder: string, parent: string): boolean {
  const sep = separator(parent);
  return folder === parent || folder.startsWith(parent.endsWith(sep) ? parent : parent + sep);
}

/** The folder and the folders above it, topmost first. */
export function ancestors(folder: string): Directory[] {
  const sep = separator(folder);
  const prefix = folder.match(/^(\\\\\?\\|\/)?/)![0];
  const names = folder.slice(prefix.length).split(sep).filter(Boolean);
  const found = names.map((name, i) => {
    const path = prefix + names.slice(0, i + 1).join(sep);
    // A drive needs its separator: "C:\".
    return { name, path: /^[A-Z]:$/i.test(name) && i === 0 ? path + sep : path };
  });
  return found.length ? found : [{ name: folder, path: folder }];
}
