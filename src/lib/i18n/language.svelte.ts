import en from "./en.json";
import type { Lang, Messages } from "./index";

/** The active UI language. Reactive, so all texts on the page follow a switch. */
class Language {
  code = $state<Lang>("en");
  messages = $state.raw<Messages>(en);
}

export const language = new Language();
