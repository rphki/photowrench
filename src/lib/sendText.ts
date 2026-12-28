import { touchScreen } from "./state.svelte";

async function copyText(text: string): Promise<"copied" | "failed"> {
  try {
    await navigator.clipboard.writeText(text);
    return "copied";
  } catch {
    return "failed";
  }
}

/** Opens the share menu of a phone. Everywhere else copying the text is easier. */
export async function sendText(title: string, text: string): Promise<"sent" | "copied" | "failed"> {
  if (!touchScreen || !navigator.canShare?.({ text })) return copyText(text);
  try {
    await navigator.share({ title, text });
    return "sent";
  } catch (e) {
    // Nothing to do if the user has cancelled.
    return (e as Error).name === "AbortError" ? "sent" : copyText(text);
  }
}
