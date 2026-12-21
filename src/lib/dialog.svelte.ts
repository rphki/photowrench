/**
 * In-app dialogs, used where there are no native ones (web app). One dialog at a time; a new one
 * replaces an open one (which then counts as cancelled).
 */
import type { MessageAnswer, MessageOptions } from "./platform/types";

interface OpenDialog extends MessageOptions {
  text: string;
  resolve: (answer: MessageAnswer) => void;
}

class Dialogs {
  current = $state<OpenDialog | null>(null);

  show(text: string, options: MessageOptions): Promise<MessageAnswer> {
    this.current?.resolve("cancel");
    return new Promise((resolve) => {
      this.current = { ...options, text, resolve };
    });
  }

  answer(answer: MessageAnswer) {
    const d = this.current;
    this.current = null;
    d?.resolve(answer);
  }
}

export const dialogs = new Dialogs();
