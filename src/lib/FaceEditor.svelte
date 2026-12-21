<script lang="ts">
  /**
   * Face ellipses of the Center Bloat Correction, drawn over the uncorrected image.
   * Drag inside an ellipse to move it, the round handles to resize (width, height) or the
   * square handle to rotate it; drag on an empty spot to add one; × removes it.
   * `faces` are in normalised coordinates (see `Face` in correction.ts); the SVG uses pixels of
   * the preview image (`width` × `height`).
   */
  import { MAX_FACES, type Face } from "./correction";
  import { t } from "./i18n";

  let {
    width,
    height,
    faces = $bindable(),
  }: {
    width: number;
    height: number;
    faces: Face[];
  } = $props();

  let svg: SVGSVGElement;
  const half = $derived(Math.hypot(width, height) / 2);

  // Normalised ↔ pixels.
  const px = (x: number) => x * half + width / 2;
  const py = (y: number) => y * half + height / 2;
  const nx = (x: number) => (x - width / 2) / half;
  const ny = (y: number) => (y - height / 2) / half;

  type Drag =
    | { kind: "move"; index: number; dx: number; dy: number }
    | { kind: "rx" | "ry" | "rotate"; index: number }
    | { kind: "new"; index: number; x0: number; y0: number };
  let drag = $state<Drag | null>(null);

  function toImage(e: PointerEvent): { x: number; y: number } {
    const r = svg.getBoundingClientRect();
    return { x: ((e.clientX - r.left) / r.width) * width, y: ((e.clientY - r.top) / r.height) * height };
  }

  function begin(e: PointerEvent, d: Drag) {
    if (e.button !== 0) return;
    e.stopPropagation();
    e.preventDefault();
    drag = d;
    svg.setPointerCapture(e.pointerId);
  }

  function startNew(e: PointerEvent) {
    if (e.button !== 0 || faces.length >= MAX_FACES) return;
    const p = toImage(e);
    faces = [...faces, { cx: nx(p.x), cy: ny(p.y), rx: 0, ry: 0, angle: 0 }];
    begin(e, { kind: "new", index: faces.length - 1, x0: p.x, y0: p.y });
  }

  function startMove(e: PointerEvent, index: number) {
    const p = toImage(e);
    const f = faces[index];
    begin(e, { kind: "move", index, dx: px(f.cx) - p.x, dy: py(f.cy) - p.y });
  }

  function move(e: PointerEvent) {
    if (!drag) return;
    const p = toImage(e);
    const f = { ...faces[drag.index] };
    const rad = (f.angle * Math.PI) / 180;
    // Pointer relative to the center, in the ellipse's own (unrotated) axes, in pixels.
    const dx = p.x - px(f.cx);
    const dy = p.y - py(f.cy);
    const u = dx * Math.cos(rad) + dy * Math.sin(rad);
    const v = -dx * Math.sin(rad) + dy * Math.cos(rad);
    const min = 8 / half;
    switch (drag.kind) {
      case "move":
        f.cx = nx(p.x + drag.dx);
        f.cy = ny(p.y + drag.dy);
        break;
      case "rx":
        f.rx = Math.max(min, Math.abs(u) / half);
        break;
      case "ry":
        f.ry = Math.max(min, Math.abs(v) / half);
        break;
      case "rotate":
        // The handle sits above the top of the ellipse.
        f.angle = Math.round(((Math.atan2(dx, -dy) * 180) / Math.PI) * 10) / 10;
        break;
      case "new": {
        // Dragging spans the bounding box of a face.
        f.cx = nx((drag.x0 + p.x) / 2);
        f.cy = ny((drag.y0 + p.y) / 2);
        f.rx = Math.abs(p.x - drag.x0) / 2 / half;
        f.ry = Math.abs(p.y - drag.y0) / 2 / half;
        break;
      }
    }
    faces[drag.index] = f;
  }

  function end() {
    if (drag?.kind === "new") {
      const f = faces[drag.index];
      // A click instead of a drag adds nothing.
      if (f.rx * half < 10 || f.ry * half < 10) faces = faces.filter((_, i) => i !== drag!.index);
    }
    drag = null;
  }

  function remove(index: number) {
    faces = faces.filter((_, i) => i !== index);
  }

  let box = $state({ width: 1, height: 1 });
  /** Image pixels per screen pixel, so handles keep their screen size. */
  const unit = $derived(width / Math.max(1, box.width));
</script>

<svg
  bind:this={svg}
  bind:clientWidth={box.width}
  bind:clientHeight={box.height}
  viewBox="0 0 {width} {height}"
  preserveAspectRatio="none"
  role="application"
  aria-label={t("centerBloat.facesArea")}
  onpointerdown={startNew}
  onpointermove={move}
  onpointerup={end}
  onpointercancel={end}
>
  {#each faces as face, i (i)}
    <g transform="translate({px(face.cx)} {py(face.cy)}) rotate({face.angle})">
      <ellipse
        rx={face.rx * half}
        ry={face.ry * half}
        stroke-width={2 * unit}
        class="body"
        role="button"
        tabindex="-1"
        aria-label={t("centerBloat.moveFace")}
        onpointerdown={(e) => startMove(e, i)}
      />
      <line x1="0" y1={-face.ry * half} x2="0" y2={-face.ry * half - 24 * unit} stroke-width={1.5 * unit} />
      <circle
        cx={face.rx * half}
        cy="0"
        r={7 * unit}
        stroke-width={2 * unit}
        class="handle ew"
        role="button"
        tabindex="-1"
        aria-label={t("centerBloat.resizeFace")}
        onpointerdown={(e) => begin(e, { kind: "rx", index: i })}
      />
      <circle
        cx="0"
        cy={face.ry * half}
        r={7 * unit}
        stroke-width={2 * unit}
        class="handle ns"
        role="button"
        tabindex="-1"
        aria-label={t("centerBloat.resizeFace")}
        onpointerdown={(e) => begin(e, { kind: "ry", index: i })}
      />
      <rect
        x={-6 * unit}
        y={-face.ry * half - 30 * unit}
        width={12 * unit}
        height={12 * unit}
        stroke-width={2 * unit}
        class="handle rotate"
        role="button"
        tabindex="-1"
        aria-label={t("centerBloat.rotateFace")}
        onpointerdown={(e) => begin(e, { kind: "rotate", index: i })}
      />
      <g
        class="remove"
        transform="translate({face.rx * half * 0.71 + 6 * unit} {-face.ry * half * 0.71 - 6 * unit})"
        role="button"
        tabindex="-1"
        aria-label={t("centerBloat.removeFace")}
        onpointerdown={(e) => {
          e.stopPropagation();
          remove(i);
        }}
      >
        <circle r={9 * unit} />
        <path
          d="M {-4 * unit} {-4 * unit} L {4 * unit} {4 * unit} M {4 * unit} {-4 * unit} L {-4 * unit} {4 * unit}"
          stroke-width={2 * unit}
        />
      </g>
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
    cursor: crosshair;
    color: #30d158;
  }
  .body {
    fill: rgba(48, 209, 88, 0.08);
    stroke: currentColor;
    cursor: move;
    filter: drop-shadow(0 0 1px #000);
  }
  line {
    stroke: currentColor;
  }
  .handle {
    fill: rgba(0, 0, 0, 0.4);
    stroke: currentColor;
  }
  .ew {
    cursor: ew-resize;
  }
  .ns {
    cursor: ns-resize;
  }
  .rotate {
    cursor: grab;
  }
  .remove {
    cursor: pointer;
  }
  .remove circle {
    fill: #ff453a;
  }
  .remove path {
    stroke: #fff;
  }
</style>
