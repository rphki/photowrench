/** New names for renaming images in order: `Trip_01`, `Trip_02`, … */
import type { ImageEntry } from "./platform/types";

export interface Rule {
  prefix: string;
  start: number;
  /** Append the previous name. */
  keepName: boolean;
}

export function splitName(name: string): [stem: string, extension: string] {
  const dot = name.lastIndexOf(".");
  return dot > 0 ? [name.slice(0, dot), name.slice(dot)] : [name, ""];
}

/** New names without the extension. Leading zeros keep the order in programs that compare letters. */
export function numberedNames(images: ImageEntry[], { prefix, start, keepName }: Rule): string[] {
  const digits = Math.max(2, String(start + images.length - 1).length);
  // A second run replaces the number of the first one instead of adding another.
  const numbered = new RegExp(`^\\d{${digits}}_(?=.)`);
  return images.map(({ name }, i) => {
    const number = prefix + String(start + i).padStart(digits, "0");
    if (!keepName) return number;
    const [stem] = splitName(name);
    const rest = stem.startsWith(prefix) ? stem.slice(prefix.length) : stem;
    return `${number}_${numbered.test(rest) ? rest.replace(numbered, "") : stem}`;
  });
}
