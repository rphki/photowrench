<script lang="ts">
  /**
   * Puts images in order by dragging and gives them numbered names, so that every program that
   * sorts by name shows them in this order (desktop).
   */
  import { flip } from "svelte/animate";
  import { THUMB, imageUrl, type ImageEntry } from "./api";
  import { numberedNames, splitName } from "./numbering";
  import { folderName } from "./paths";
  import { app } from "./state.svelte";
  import Icon from "./Icon.svelte";
  import { t, tn } from "./i18n";

  const KEEP = "photowrench.keepName";

  let images = $state.raw(app.arranging);
  let prefix = $state(`${folderName(app.folder ?? "").replace(/[\\/:*?"<>|]/g, "")}_`);
  let start = $state<number | null>(1);
  let keepName = $state(localStorage.getItem(KEEP) === "1");
  let busy = $state(false);
  /** The image the keys move. */
  let focused = $state<string | null>(null);

  const first = $derived(Math.max(0, Math.min(999999, Math.trunc(start ?? 1))));
  const stems = $derived(numberedNames(images, { prefix, start: first, keepName }));
  const names = $derived(stems.map((stem, i) => stem + splitName(images[i].name)[1]));

  // Images that are not renamed keep their names.
  const others = $derived.by(() => {
    const renamed = new Set(images.map((i) => i.name));
    return new Set(app.otherNames(renamed).map((name) => name.toLowerCase()));
  });
  const taken = $derived(names.find((name) => others.has(name.toLowerCase())));
  const unchanged = $derived(names.every((name, i) => name === images[i].name));

  function move(path: string, to: number) {
    const from = images.findIndex((i) => i.path === path);
    to = Math.max(0, Math.min(images.length - 1, to));
    if (from < 0 || from === to) return;
    const next = [...images];
    next.splice(to, 0, ...next.splice(from, 1));
    images = next;
    app.rearranged = true;
  }

  // --- Dragging ---
  // Pointer events, as the webviews hand HTML drag and drop to the system.

  let grid: HTMLElement;
  let scroll: HTMLElement;
  let drag = $state<{ entry: ImageEntry; id: number; x: number; y: number; moved: boolean } | null>(null);
  let scrolling = 0;

  function columns(): number {
    return getComputedStyle(grid).gridTemplateColumns.split(" ").length;
  }

  /** The place under the pointer. Computed, as the tiles are moving while they make room. */
  function placeAt(x: number, y: number): number {
    const box = grid.getBoundingClientRect();
    const tile = grid.firstElementChild!.getBoundingClientRect();
    const style = getComputedStyle(grid);
    const count = columns();
    const width = (box.width + parseFloat(style.columnGap)) / count;
    const height = tile.height + parseFloat(style.rowGap);
    const column = Math.max(0, Math.min(count - 1, Math.floor((x - box.left) / width)));
    const row = Math.max(0, Math.floor((y - box.top) / height));
    return row * count + column;
  }

  function startDrag(e: PointerEvent, entry: ImageEntry) {
    if (e.button !== 0 || busy) return;
    focused = entry.path;
    scroll.setPointerCapture(e.pointerId);
    drag = { entry, id: e.pointerId, x: e.clientX, y: e.clientY, moved: false };
  }

  function dragTo(e: PointerEvent) {
    if (drag?.id !== e.pointerId) return;
    if (!drag.moved && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 6) return;
    if (!drag.moved) scrolling = requestAnimationFrame(autoScroll);
    drag = { ...drag, x: e.clientX, y: e.clientY, moved: true };
    move(drag.entry.path, placeAt(e.clientX, e.clientY));
  }

  /** Scrolls while the image is held at the upper or lower edge. */
  function autoScroll() {
    if (!drag) return;
    const box = scroll.getBoundingClientRect();
    const edge = 70;
    const speed = Math.max(0, edge - (box.bottom - drag.y)) - Math.max(0, edge - (drag.y - box.top));
    if (speed) {
      const before = scroll.scrollTop;
      scroll.scrollTop += Math.max(-24, Math.min(24, speed / 3));
      if (scroll.scrollTop !== before) move(drag.entry.path, placeAt(drag.x, drag.y));
    }
    scrolling = requestAnimationFrame(autoScroll);
  }

  function endDrag() {
    cancelAnimationFrame(scrolling);
    drag = null;
  }

  // --- Keys ---

  async function onKeydown(e: KeyboardEvent) {
    if (document.querySelector("dialog[open]") || app.viewer || e.isComposing) return;
    if (e.key === "Escape") {
      e.preventDefault();
      if (drag) endDrag();
      else if (!busy) void app.closeArrange();
      return;
    }
    if ((e.target as HTMLElement).closest("input")) return;
    const steps: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -columns(), ArrowDown: columns() };
    if (!(e.key in steps) || busy || drag || !images.length) return;
    e.preventDefault();
    const index = images.findIndex((i) => i.path === focused);
    const to = index < 0 ? 0 : Math.max(0, Math.min(images.length - 1, index + steps[e.key]));
    // Alt moves the image, without it the keys choose another one.
    if (e.altKey && index >= 0) move(focused!, to);
    else focused = images[to].path;
    requestAnimationFrame(() => grid.children[to]?.scrollIntoView({ block: "nearest" }));
  }

  async function submit(e: SubmitEvent) {
    e.preventDefault();
    if (busy || taken || unchanged) return;
    busy = true;
    localStorage.setItem(KEEP, keepName ? "1" : "0");
    await app.renameAll(images, stems);
    busy = false;
  }
</script>

<svelte:window onkeydown={onKeydown} />

<form class="arrange" onsubmit={submit}>
  <header class="bar">
    <button type="button" class="icon" onclick={() => app.closeArrange()} title={t("editor.backTitle")} aria-label={t("editor.backTitle")}
      ><Icon name="close" /></button
    >
    <h1>{t("arrange.title")}</h1>
    <span class="count">{tn("browser.imageCount", images.length)}</span>
    <span class="spacer"></span>
    <button type="button" class="soft" onclick={() => app.closeArrange()}>{t("dialog.cancel")}</button>
    <button class="primary" disabled={busy || !!taken || unchanged}>{tn("arrange.rename", images.length)}</button>
  </header>
  <div class="body">
    <!-- svelte-ignore a11y_no_static_element_interactions -->
    <div
      class={["scroll", { dragging: drag?.moved }]}
      bind:this={scroll}
      onpointermove={dragTo}
      onpointerup={endDrag}
      onpointercancel={endDrag}
    >
      <p>{t("arrange.hint")}</p>
      <div class="grid" bind:this={grid} role="listbox" aria-label={t("browser.images")}>
        {#each images as image, i (image.path)}
          <div
            class={["tile", { focused: focused === image.path, held: drag?.moved && drag.entry.path === image.path }]}
            animate:flip={{ duration: 160 }}
            role="option"
            aria-selected={focused === image.path}
            tabindex="-1"
            onpointerdown={(e) => startDrag(e, image)}
          >
            <div class="picture">
              <img src={imageUrl(image, THUMB)} alt="" loading="lazy" decoding="async" draggable="false" />
              <b>{first + i}</b>
            </div>
            <div class={["new", { taken: names[i] === taken }]} title={names[i]}>{names[i]}</div>
            <div class="old" title={image.name}>{image.name}</div>
          </div>
        {/each}
      </div>
    </div>
    <aside>
      <h2>{t("arrange.newName")}</h2>
      <label>{t("arrange.prefix")}<input bind:value={prefix} spellcheck="false" autocomplete="off" /></label>
      <label>{t("arrange.start")}<input class="number" type="number" min="0" max="999999" step="1" bind:value={start} /></label>
      <label class="check"><input type="checkbox" bind:checked={keepName} />{t("arrange.keepName")}</label>
      {#if images.length}
        <div class="example">
          <small>{t("arrange.example")}</small>
          <span>{images[0].name}</span>
          <strong>{names[0]}</strong>
        </div>
      {/if}
      {#if taken}<p class="error" role="alert">{t("backend.nameTaken", { detail: taken })}</p>{/if}
      <p>{t("arrange.explain")}</p>
    </aside>
  </div>
</form>

{#if drag?.moved}
  <img class="ghost" src={imageUrl(drag.entry, THUMB)} alt="" style:left="{drag.x}px" style:top="{drag.y}px" />
{/if}

<style>
  .arrange {
    display: flex;
    flex-direction: column;
    height: 100%;
    font-size: 14px;
  }
  h1 {
    margin: 0 4px;
    font-size: 16px;
    font-weight: 600;
  }
  .count,
  p,
  small,
  .old {
    color: var(--muted);
  }
  .body {
    display: flex;
    flex: 1;
    min-height: 0;
  }
  .scroll {
    flex: 1;
    min-width: 0;
    padding: 20px 26px;
    overflow-y: auto;
    user-select: none;
    -webkit-user-select: none;
  }
  .scroll.dragging {
    cursor: grabbing;
  }
  .scroll > p {
    margin: 0 0 20px;
  }
  .grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(170px, 1fr));
    gap: 24px 18px;
  }
  .tile {
    min-width: 0;
    outline: none;
    cursor: grab;
  }
  .dragging .tile {
    cursor: grabbing;
  }
  .picture {
    position: relative;
    height: 136px;
    border-radius: 9px;
    background: #1e1e21;
    overflow: hidden;
  }
  .picture img {
    display: block;
    width: 100%;
    height: 100%;
    object-fit: contain;
  }
  .focused .picture {
    outline: 3px solid var(--accent);
    outline-offset: 2px;
  }
  .held .picture img {
    opacity: 0.25;
  }
  b {
    position: absolute;
    top: 8px;
    left: 8px;
    min-width: 12px;
    padding: 2px 7px;
    border-radius: 8px;
    background: #000b;
    text-align: center;
  }
  .new,
  .old {
    overflow: hidden;
    font-size: 13px;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .new {
    margin-top: 8px;
    font-weight: 600;
  }
  .taken,
  .error {
    color: var(--danger);
  }
  aside {
    display: flex;
    flex: none;
    flex-direction: column;
    gap: 18px;
    box-sizing: border-box;
    width: 290px;
    padding: 20px;
    overflow-y: auto;
    border-left: 1px solid var(--border);
    background: var(--panel);
  }
  h2 {
    margin: 0;
    font-size: 15px;
    font-weight: 600;
  }
  label {
    display: flex;
    flex-direction: column;
    gap: 6px;
    color: var(--muted);
  }
  .number {
    width: 110px;
  }
  .check {
    flex-direction: row;
    align-items: center;
    gap: 10px;
    color: var(--text);
  }
  .check input {
    flex: none;
    width: 18px;
    height: 18px;
    margin: 0;
  }
  .example {
    display: flex;
    flex-direction: column;
    gap: 3px;
    padding: 14px;
    border-radius: 12px;
    background: var(--bg);
    overflow-wrap: anywhere;
  }
  .example strong {
    font-weight: 600;
  }
  aside p {
    margin: 0;
    font-size: 13px;
    line-height: 1.45;
  }
  .ghost {
    position: fixed;
    z-index: 10;
    max-width: 190px;
    max-height: 150px;
    border-radius: 9px;
    box-shadow:
      0 0 0 3px var(--accent),
      0 16px 32px #000a;
    pointer-events: none;
    transform: translate(-50%, -50%) rotate(-2deg);
  }
</style>
