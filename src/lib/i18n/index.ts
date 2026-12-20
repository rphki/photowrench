import { invoke } from "@tauri-apps/api/core";
import { de } from "./de";
import { en, type MessageKey, type Messages } from "./en";
import { es } from "./es";
import { fr } from "./fr";
import { it } from "./it";

export type Lang = "en" | "de" | "es" | "it" | "fr";

const dictionaries: Record<Lang, Messages> = { en, de, es, it, fr };

let lang: Lang = "en";
let messages: Messages = en;

/** The active UI language. */
export function currentLang(): Lang {
  return lang;
}

/** Primary subtag of a BCP 47 tag if it is a supported language ("de-AT" → "de"). */
function supported(tag: string): Lang | undefined {
  const primary = tag.split(/[-_]/)[0].toLowerCase();
  return primary in dictionaries ? (primary as Lang) : undefined;
}

/**
 * Picks the UI language once, before the first render. The backend detects it from the system,
 * so menus, backend messages and the webview agree; `navigator.languages` is only the fallback.
 */
export async function initI18n(): Promise<void> {
  let detected: Lang | undefined;
  try {
    detected = supported(await invoke<string>("ui_language"));
  } catch {
    detected = navigator.languages.map(supported).find((l) => l !== undefined);
  }
  lang = detected ?? "en";
  messages = dictionaries[lang];
  document.documentElement.lang = lang;
}

type Params = Record<string, string | number>;

function fill(text: string, params?: Params): string {
  if (!params) return text;
  return text.replace(/\{(\w+)\}/g, (m, name: string) => (name in params ? String(params[name]) : m));
}

/** Translated text for `key`, with `{name}` placeholders filled from `params`. */
export function t(key: MessageKey, params?: Params): string {
  return fill(messages[key] ?? en[key], params);
}

type PluralBase = MessageKey extends infer K ? (K extends `${infer B}.one` ? B : never) : never;

/** Plural form: picks `<base>.one` or `<base>.other` for `count` and fills `{count}`. */
export function tn(base: PluralBase, count: number, params?: Params): string {
  const form = new Intl.PluralRules(lang).select(count) === "one" ? "one" : "other";
  return t(`${base}.${form}` as MessageKey, { count: formatNumber(count), ...params });
}

export function formatNumber(value: number, options?: Intl.NumberFormatOptions): string {
  return new Intl.NumberFormat(lang, options).format(value);
}

/** Date and time in the UI language, e.g. "14 Jul 2024, 18:03" or "14.07.2024, 18:03". */
export function formatDateTime(date: Date): string {
  return new Intl.DateTimeFormat(lang, { dateStyle: "medium", timeStyle: "short" }).format(date);
}
