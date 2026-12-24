<script lang="ts">
  import { onMount } from "svelte";
  import { FULL, PREVIEW, imageUrl, platform } from "#lib/api.ts";
  import { layout, nextScale, pinch, scrollPixels } from "#lib/viewerZoom.js";
  import type { ZoomAction } from "#lib/platform/types.ts";
  import { app, isTrashKey } from "#lib/state.svelte.ts";
  import Icon from "#lib/Icon.svelte";
  import { t } from "#lib/i18n/index.ts";

  let dialog: HTMLDialogElement;
  let idle = $state(false);
  let timer: ReturnType<typeof setTimeout>;
  let paging = false;
  let closing = false;
  let restore: Promise<() => Promise<void>>;
  let width = $state(0);
  let height = $state(0);
  let dpr = $state(1);
  let zoom = $state<number | null>(null);
  let center = $state({ x: 0.5, y: 0.5 });
  let drag = $state<{ id: number; x: number; y: number } | null>(null);
  let photo = $state<{ url: string; width: number; height: number } | null>(null);
  let failed = $state("");
  const entry = $derived(app.current);
  const original = $derived(entry ? imageUrl(entry, FULL) + "&original=1" : "");

  const frame = $derived(photo?.url === original && width && height
    ? layout(photo, { width, height, dpr }, zoom, center) : null);
  const movable = $derived(frame && (frame.x.movable || frame.y.movable));

  function loaded(img: HTMLImageElement) {
    if (img.getAttribute("src") !== original) return;
    photo = { url: original, width: img.naturalWidth, height: img.naturalHeight };
  }

  function adjust(action: ZoomAction) {
    if (action === "fit") {
      zoom = null;
      center = { x: 0.5, y: 0.5 };
    } else if (action === "actual") {
      zoom = 1;
    } else if (frame) {
      zoom = nextScale(frame.scale, action === "in");
    }
  }

  function pan(dx: number, dy: number) {
    if (!frame) return;
    const { x, y } = frame;
    if (dx && x.movable) center.x = Math.min(1, Math.max(0, x.center + dx / x.size));
    if (dy && y.movable) center.y = Math.min(1, Math.max(0, y.center + dy / y.size));
  }

  let gestureScale: number | null = null;

  function magnify(factor: number, x = width / 2, y = height / 2) {
    if (!frame || factor === 1 || factor <= 0 || !Number.isFinite(factor)) return;
    const result = pinch(frame, factor, x - width / 2, y - height / 2);
    zoom = result.scale;
    center = result.center;
  }

  function wheel(e: WheelEvent) {
    e.preventDefault();
    if (gestureScale !== null || closing || paging) return;
    const delta = scrollPixels(e, width, height);
    // Chromium delivers trackpad pinch as Ctrl-wheel.
    if (e.ctrlKey) magnify(Math.exp(-delta.y / 100), e.clientX, e.clientY);
    else pan(delta.x, delta.y);
  }

  function gesture(e: Event) {
    e.preventDefault();
    // WebKit reports cumulative scale relative to gesturestart.
    if (e.type === "gesturestart") {
      gestureScale = 1;
    } else if (e.type === "gestureend") {
      gestureScale = null;
    } else if (gestureScale !== null && !closing && !paging) {
      const { scale, clientX, clientY } = e as MouseEvent & { scale: number };
      if (scale > 0 && Number.isFinite(scale)) {
        magnify(scale / gestureScale, clientX, clientY);
        gestureScale = scale;
      }
    }
  }

  function startDrag(e: PointerEvent) {
    if (!movable || e.button !== 0) return;
    dialog.setPointerCapture(e.pointerId);
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY };
    wake();
  }

  function move(e: PointerEvent) {
    wake();
    if (drag?.id !== e.pointerId) return;
    pan(drag.x - e.clientX, drag.y - e.clientY);
    drag.x = e.clientX;
    drag.y = e.clientY;
  }

  function wake() {
    idle = false;
    clearTimeout(timer);
    timer = setTimeout(() => (idle = true), 1800);
  }

  async function close() {
    if (closing || paging) return;
    closing = true;
    try {
      await (await restore)();
    } finally {
      dialog.close();
      app.viewer = false;
    }
  }

  async function page(delta: number) {
    if (paging || closing) return;
    drag = null;
    gestureScale = null;
    paging = true;
    try {
      if (app.view === "edit") await app.step(delta);
      else app.select(app.selected + delta);
    } finally {
      paging = false;
    }
  }

  function keydown(e: KeyboardEvent) {
    if (e.altKey) return;
    if (isTrashKey(e)) {
      e.preventDefault();
      if (!e.repeat && !paging && !closing) void app.trash();
      return;
    }
    const modified = e.metaKey || e.ctrlKey;
    const actions: Record<string, ZoomAction> = { "+": "in", "-": "out", "1": "actual", "0": "fit" };
    const action = actions[e.key] ?? (modified && e.key === "=" ? "in" : null);
    if (action) {
      e.preventDefault();
      adjust(action);
      return;
    }
    if (modified) return;
    if (e.key.toLowerCase() === "m" && platform.files && app.view === "browse") {
      if (!e.repeat && !paging && !closing) {
        app.toggleMark();
        // The last marked image was unmarked while only marked ones were shown.
        if (!app.current) void close();
      }
      return;
    }
    if (e.key === "Escape" || e.key === " ") {
      e.preventDefault();
      if (!e.repeat) void close();
    } else if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
      e.preventDefault();
      void page(e.key === "ArrowLeft" ? -1 : 1);
    }
  }

  onMount(() => {
    dialog.showModal();
    app.closeViewer = close;
    wake();
    restore = platform.enterViewer!(adjust).catch((error) => {
      console.error(error);
      return async () => {};
    });
    const listeners = new AbortController();
    const options = { passive: false, signal: listeners.signal };
    dialog.addEventListener("wheel", wheel, options);
    for (const type of ["gesturestart", "gesturechange", "gestureend"]) {
      dialog.addEventListener(type, gesture, options);
    }
    return () => {
      app.closeViewer = null;
      listeners.abort();
      clearTimeout(timer);
    };
  });
</script>

<svelte:window onkeydown={keydown} bind:devicePixelRatio={dpr} />
<dialog
  bind:this={dialog}
  bind:clientWidth={width}
  bind:clientHeight={height}
  class={{ idle: idle && !drag, movable, dragging: !!drag }}
  aria-label={entry?.name}
  onpointerdown={startDrag}
  onpointermove={move}
  onlostpointercapture={() => (drag = null)}
  oncontextmenu={(e) => { e.preventDefault(); void platform.popupZoomMenu?.(); }}
  oncancel={(e) => { e.preventDefault(); void close(); }}
>
  {#if entry}
    {#key original}
      {#if failed === original}
        <p>{t("image.cannotDisplay")}</p>
      {:else}
        {#if !frame}
          <img src={imageUrl(entry, PREVIEW)} alt="" draggable="false" />
        {/if}
        <img
          src={original}
          alt={entry.name}
          draggable="false"
          style:visibility={frame ? "visible" : "hidden"}
          style:width={frame && `${frame.x.size}px`}
          style:height={frame && `${frame.y.size}px`}
          style:left={frame && `${frame.x.offset}px`}
          style:top={frame && `${frame.y.offset}px`}
          onload={(e) => loaded(e.currentTarget as HTMLImageElement)}
          onerror={(e) => { if (e.currentTarget.getAttribute("src") === original) failed = original; }}
        />
      {/if}
    {/key}
    {#if app.marked.has(entry.name)}
      <span class="marked" role="img" aria-label={t("mark.marked")}><Icon name="check" /></span>
    {/if}
  {/if}
</dialog>

<style>
  dialog {
    position: fixed;
    inset: 0;
    width: 100%;
    height: 100%;
    max-width: none;
    max-height: none;
    margin: 0;
    padding: 0;
    border: 0;
    background: black;
    color: var(--text);
    overflow: hidden;
    overscroll-behavior: none;
    user-select: none;
  }
  dialog[open] {
    display: grid;
    place-items: center;
  }
  dialog.movable {
    cursor: grab;
  }
  dialog.dragging {
    cursor: grabbing;
  }
  dialog.idle {
    cursor: none;
  }
  .marked {
    position: absolute;
    top: 20px;
    right: 20px;
    display: flex;
    padding: 8px;
    border-radius: 50%;
    background: var(--accent);
    color: var(--on-accent);
    pointer-events: none;
  }
  .marked :global(svg) {
    stroke-width: 3;
  }
  img {
    position: absolute;
    width: 100%;
    height: 100%;
    object-fit: contain;
  }
</style>
