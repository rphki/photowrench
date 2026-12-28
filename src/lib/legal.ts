import { currentLang } from "./i18n";

/** The legal pages on rphki.com exist in every UI language. */
export const legalUrl = (page: "impressum" | "privacy-photowrench") =>
  `https://rphki.com/${currentLang()}/${page}.html`;
