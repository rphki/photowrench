<script lang="ts">
  /**
   * Guide lines for the perspective correction, drawn over the uncorrected image.
   * In drawing mode, dragging on the image adds a line of that kind (at most
   * MAX_LINES_PER_KIND; a further one replaces the oldest). Endpoints can always be dragged.
   * Coordinates are pixels of the preview image (`width` × `height`).
   */
  import { MAX_LINES_PER_KIND, type GuideLine, type LineKind } from "./correction";
  import { t } from "./i18n";

  let {
    width,
    height,
    lines = $bindable(),
    mode,
    onchange,
  }: {
    width: number;
    height: number;
    lines: GuideLine[];
    /** Kind of line a drag on the image draws; null = only moving endpoints. */
    mode: LineKind | null;
    /** Called after a line was added or moved. */
    onchange: () => void;
  } = $props();

  let svg: SVGSVGElement;
  /** Line being drawn or moved: index and which endpoint. */
  let drag = $state<{ index: number; end: 1 | 2; created: boolean } | null>(null);

  function toImage(e: PointerEvent): { x: number; y: number } {
    const r = svg.getBoundingClientRect();
    const clamp = (v: number, max: number) => Math.max(0, Math.min(max, v));
    return {
      x: clamp(((e.clientX - r.left) / r.width) * width, width),
      y: clamp(((e.clientY - r.top) / r.height) * height, height),
    };
  }

  function startLine(e: PointerEvent) {
    if (!mode || e.button !== 0) return;
    const p = toImage(e);
    const next = [...lines];
    const sameKind = next.filter((l) => l.kind === mode);
    if (sameKind.length >= MAX_LINES_PER_KIND) next.splice(next.indexOf(sameKind[0]), 1);
    next.push({ kind: mode, x1: p.x, y1: p.y, x2: p.x, y2: p.y });
    lines = next;
    drag = { index: next.length - 1, end: 2, created: true };
    svg.setPointerCapture(e.pointerId);
    e.preventDefault();
  }

  function startHandle(e: PointerEvent, index: number, end: 1 | 2) {
    if (e.button !== 0) return;
    e.stopPropagation();
    e.preventDefault();
    drag = { index, end, created: false };
    svg.setPointerCapture(e.pointerId);
  }

  function move(e: PointerEvent) {
    if (!drag) return;
    const p = toImage(e);
    const line = { ...lines[drag.index] };
    if (drag.end === 1) {
      line.x1 = p.x;
      line.y1 = p.y;
    } else {
      line.x2 = p.x;
      line.y2 = p.y;
    }
    lines[drag.index] = line;
  }

  function end() {
    if (!drag) return;
    const line = lines[drag.index];
    const tooShort = Math.hypot(line.x2 - line.x1, line.y2 - line.y1) < Math.max(width, height) * 0.02;
    if (drag.created && tooShort) {
      lines = lines.filter((_, i) => i !== drag!.index);
    } else {
      onchange();
    }
    drag = null;
  }

  /** Esc while drawing cancels the line being drawn. Returns true if it did. */
  export function cancel(): boolean {
    if (!drag?.created) return false;
    lines = lines.filter((_, i) => i !== drag!.index);
    drag = null;
    return true;
  }

  // Handles and strokes keep their screen size: scale by image pixels per screen pixel.
  let box = $state({ width: 1, height: 1 });
  const unit = $derived(width / Math.max(1, box.width));
</script>

<svg
  bind:this={svg}
  bind:clientWidth={box.width}
  bind:clientHeight={box.height}
  class={{ drawing: mode !== null }}
  viewBox="0 0 {width} {height}"
  preserveAspectRatio="none"
  role="application"
  aria-label={t("perspective.linesArea")}
  onpointerdown={startLine}
  onpointermove={move}
  onpointerup={end}
  onpointercancel={end}
>
  {#each lines as line, i (i)}
    <g class={line.kind}>
      <line x1={line.x1} y1={line.y1} x2={line.x2} y2={line.y2} stroke-width={2 * unit} />
      {#each [1, 2] as const as endpoint (endpoint)}
        <circle
          cx={endpoint === 1 ? line.x1 : line.x2}
          cy={endpoint === 1 ? line.y1 : line.y2}
          r={7 * unit}
          stroke-width={2 * unit}
          role="button"
          tabindex="-1"
          aria-label={t("perspective.moveEndpoint")}
          onpointerdown={(e) => startHandle(e, i, endpoint)}
        />
      {/each}
    </g>
  {/each}
</svg>

<style>
  svg {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    touch-action: none;
  }
  svg.drawing {
    cursor: crosshair;
  }
  line {
    stroke: currentColor;
    filter: drop-shadow(0 0 1px #000);
  }
  circle {
    fill: rgba(0, 0, 0, 0.35);
    stroke: currentColor;
    cursor: grab;
  }
  .vertical {
    color: #ffd60a;
  }
  .horizontal {
    color: #64d2ff;
  }
</style>
