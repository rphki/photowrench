import { currentLang } from "./i18n";

/** The legal pages on rphki.com exist in German and English. */
export const legalUrl = (page: "impressum" | "privacy-photowrench") =>
  `https://rphki.com/${currentLang() === "de" ? "de" : "en"}/${page}.html`;
