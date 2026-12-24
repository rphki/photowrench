/** Names of the marked images of each folder. They stay across restarts. */
const MARKS = "photowrench.marks";

function all(): Record<string, string[]> {
  try {
    return JSON.parse(localStorage.getItem(MARKS) ?? "{}") ?? {};
  } catch {
    return {};
  }
}

export function loadMarks(folder: string): string[] {
  return all()[folder] ?? [];
}

export function storeMarks(folder: string, names: string[]) {
  const { [folder]: _, ...others } = all();
  localStorage.setItem(MARKS, JSON.stringify(names.length ? { ...others, [folder]: names } : others));
}
