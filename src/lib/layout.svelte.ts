/** Which parts of the desktop window are shown; remembered. */
const LAYOUT = "photowrench.layout";

const defaults = { tree: true, info: true, tools: true, filmstrip: true };
export type Panel = keyof typeof defaults;

function stored(): Partial<typeof defaults> {
  try {
    return JSON.parse(localStorage.getItem(LAYOUT) ?? "{}") ?? {};
  } catch {
    return {};
  }
}

class Layout {
  shown = $state({ ...defaults, ...stored() });

  toggle(panel: Panel) {
    this.shown[panel] = !this.shown[panel];
    localStorage.setItem(LAYOUT, JSON.stringify(this.shown));
  }
}

export const layout = new Layout();
