/**
 * Build-time feature flags, shared by the desktop app and the web app.
 *
 * Defaults live in `features.json`. A flag can be overridden for one build or dev run with an
 * environment variable `VITE_FEATURE_<NAME>=1` (or `0`), e.g.
 * `VITE_FEATURE_PERSPECTIVE=1 npm run tauri dev`.
 *
 * A disabled feature is only hidden in the UI: its code, shader path and tests stay in place, and
 * its settings keep their neutral defaults, so the result is the same as with the feature unused.
 * `recentFolders` also stops storing data and deletes what is stored.
 */
import defaults from "./features.json";

type Feature = keyof typeof defaults;

function flag(name: Feature): boolean {
  const override = (import.meta.env as Record<string, string | undefined>)[`VITE_FEATURE_${name.toUpperCase()}`];
  if (override === undefined || override === "") return defaults[name];
  return override === "1" || override.toLowerCase() === "true";
}

export const features: Record<Feature, boolean> = {
  perspective: flag("perspective"),
  /** The Diagonal mode of Edge Stretch Correction; without it the tool is a simple on/off setting. */
  diagonal: flag("diagonal"),
  /** Recently opened folders on the start page. Without it none are stored and an older list is deleted. */
  recentFolders: flag("recentFolders"),
};
