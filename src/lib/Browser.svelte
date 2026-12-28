<script lang="ts">
  import { onMount, tick } from "svelte";
  import { THUMB, imageUrl, platform } from "./api";
  import type { Directory, ImageEntry, OpenMode } from "./platform/types";
  import { layout } from "./layout.svelte";
  import { splitName } from "./numbering";
  import { folderName } from "./paths";
  import { app, isTrashKey, storedNumber, touchScreen } from "./state.svelte";
  import Brand from "./Brand.svelte";
  import FolderTree from "./FolderTree.svelte";
  import Icon from "./Icon.svelte";
  import LanguageSwitch from "./LanguageSwitch.svelte";
  import MarkBar from "./MarkBar.svelte";
  import OverviewBar from "./OverviewBar.svelte";
  import Preview from "./Preview.svelte";
  import StartPage from "./StartPage.svelte";
  import Thumbnail from "./Thumbnail.svelte";
  import Toast from "./Toast.svelte";
  import centerBloatImage from "./assets/center-bloat.svg";
  import edgeStretchImage from "./assets/edge-stretch.svg";
  import { t, tn } from "./i18n";
  import { legalUrl } from "./legal";

  const THUMB_KEY = "photowrench.thumbSize";
  const PREVIEW_KEY = "photowrench.previewWidth";
  const TREE_KEY = "photowrench.treeWidth";
  const MIN_PREVIEW = 220;
  const MIN_TREE = 170;
  const MIN_GRID = 260;

  /** The desktop app has its own header, start page and sidebars. */
  const desktop = platform.files !== null;

  const mac = navigator.platform.startsWith("Mac");

  let thumbSize = $state(storedNumber(THUMB_KEY, desktop ? 190 : 160));
  let previewWidth = $state(storedNumber(PREVIEW_KEY, desktop ? 300 : 420));
  let treeWidth = $state(storedNumber(TREE_KEY, 248));
  let grid: HTMLDivElement | undefined = $state();
  let main: HTMLDivElement | undefined = $state();
  let dragging = $state(false);
  let scroll: HTMLDivElement | undefined = $state();
  const positions = new Map<string, number>();
  const entries = $derived<(Directory | ImageEntry)[]>([...app.directories, ...app.images]);
  const selected = $derived(app.directoryIndex ?? app.directories.length + app.selected);
  const parent = $derived(app.directories[0]?.name === ".." ? app.directories[0] : null);
  /** Single images have no folder: how many they are takes the place of its name. */
  const title = $derived(app.picked ? tn("web.picked", app.images.length) : app.folder ?? "");
  const folderCount = $derived(app.directories.length - (parent ? 1 : 0));

  function select(index: number) {
    index = Math.max(0, Math.min(entries.length - 1, index));
    if (index < app.directories.length) app.directoryIndex = index;
    else app.select(index - app.directories.length);
  }

  async function navigate(dir: Directory) {
    if (app.loading || !app.folder || dir.path === app.folder) return;
    const previous = app.folder;
    const up = dir.name === "..";
    if (!up && scroll) positions.set(previous, scroll.scrollTop);
    await app.load(() => platform.reopen(dir.path));
    if (app.error) {
      const error = app.error;
      app.error = null;
      await platform.message(error, { kind: "error", title: t("browser.openFolder") });
      return;
    }
    const child = app.directories.findIndex((entry) => entry.path === previous);
    if (up && child >= 0) app.directoryIndex = child;
    await tick();
    if (scroll) scroll.scrollTop = up ? positions.get(dir.path) ?? 0 : 0;
    reveal(selected);
  }

  function open(index: number) {
    const dir = app.directories[index];
    if (dir) void navigate(dir);
    else app.openEditor(index - app.directories.length);
  }

  function reveal(index: number) {
    grid?.querySelector<HTMLElement>(`[data-index="${index}"]`)?.scrollIntoView({ block: "nearest" });
  }

  $effect(() => localStorage.setItem(THUMB_KEY, String(thumbSize)));
  $effect(() => localStorage.setItem(PREVIEW_KEY, String(Math.round(previewWidth))));
  $effect(() => localStorage.setItem(TREE_KEY, String(Math.round(treeWidth))));

  // Keep the selected thumbnail visible.
  $effect(() => {
    const index = selected;
    if (app.view === "browse" && !app.loading) tick().then(() => reveal(index));
  });

  const showTree = $derived(desktop && layout.shown.tree);
  const showInfo = $derived(!desktop || layout.shown.info);

  /** Limits the width of one sidebar so that the overview keeps some space beside both. */
  function clampWidth(width: number, min: number, other: number) {
    const max = (main?.clientWidth || window.innerWidth) - MIN_GRID - other;
    return Math.max(min, Math.min(max, width));
  }
  const clampPreview = (width: number) => clampWidth(width, MIN_PREVIEW, showTree ? treeWidth : 0);
  const clampTree = (width: number) => clampWidth(width, MIN_TREE, showInfo ? previewWidth : 0);

  function startDrag(e: PointerEvent, side: "tree" | "preview") {
    const handle = e.currentTarget as HTMLElement;
    handle.setPointerCapture(e.pointerId);
    dragging = true;
    const startX = e.clientX;
    const startWidth = side === "tree" ? treeWidth : previewWidth;
    const move = (ev: PointerEvent) => {
      if (side === "tree") treeWidth = clampTree(startWidth + (ev.clientX - startX));
      else previewWidth = clampPreview(startWidth - (ev.clientX - startX));
    };
    const up = () => {
      dragging = false;
      handle.removeEventListener("pointermove", move);
      handle.removeEventListener("pointerup", up);
      handle.removeEventListener("pointercancel", up);
    };
    handle.addEventListener("pointermove", move);
    handle.addEventListener("pointerup", up);
    // Without pointercancel, drag mode would get stuck, e.g. when a system dialog appears mid-drag.
    handle.addEventListener("pointercancel", up);
  }

  function openLabel(mode: OpenMode): string {
    return mode === "folder" ? t("browser.openFolder") : t("browser.openImages");
  }

  /** Number of columns in the grid, for arrow up/down. */
  function columns(): number {
    const cells = grid?.querySelectorAll<HTMLElement>(".cell");
    if (!cells || cells.length === 0) return 1;
    const top = cells[0].offsetTop;
    let n = 0;
    for (const c of cells) {
      if (c.offsetTop !== top) break;
      n++;
    }
    return Math.max(1, n);
  }

  // --- Rename, mark, trash and context menu (desktop) ---

  onMount(() =>
    platform.files?.onAction((action) => {
      if (app.view !== "browse" || app.viewer || app.home || !app.current) return;
      if (action === "open") app.openEditor();
      else if (action === "rename") startRename();
      else if (action === "mark") app.toggleMark();
      else void app.trash();
    }),
  );

  function startRename() {
    if (platform.files && app.current) app.renaming = app.current.path;
  }

  function editName(input: HTMLInputElement) {
    input.focus();
    input.select();
  }

  /** Ends editing the name; Enter and leaving the field apply it, Esc does not. */
  function endRename(input: HTMLInputElement, name: string, apply: boolean) {
    // Removing the field fires blur, too.
    if (app.renaming === null) return;
    app.renaming = null;
    const stem = input.value.trim();
    if (apply && stem && stem !== splitName(name)[0]) void app.rename(stem);
  }

  function onKeydown(e: KeyboardEvent) {
    if (app.viewer || app.view !== "browse" || app.loading || document.querySelector("dialog[open]")) return;
    if (app.home && app.folder) {
      if (e.key === "Escape") app.home = false;
      return;
    }
    const target = e.target as HTMLElement;
    if (["INPUT", "SELECT"].includes(target?.tagName)) return;
    const command = mac ? e.metaKey : e.ctrlKey;
    if (desktop && command && !e.shiftKey && !e.altKey && ["b", "i"].includes(e.key.toLowerCase())) {
      e.preventDefault();
      layout.toggle(e.key.toLowerCase() === "b" ? "tree" : "info");
      return;
    }
    if (!entries.length) return;
    // A focused button, e.g. in the folder tree.
    if (desktop && e.key === "Enter" && target?.closest("button")) return;
    if (isTrashKey(e)) {
      e.preventDefault();
      if (!e.repeat) void app.trash();
      return;
    }
    if (e.key === "F2" && platform.files) {
      e.preventDefault();
      startRename();
      return;
    }
    if (e.key.toLowerCase() === "m" && !e.metaKey && !e.ctrlKey && !e.altKey) {
      if (!e.repeat) app.toggleMark();
      return;
    }
    if (parent && (mac ? e.metaKey && e.key === "ArrowUp" : e.key === "Backspace")) {
      e.preventDefault();
      if (!e.repeat) void navigate(parent);
      return;
    }
    const moves: Record<string, number> = {
      ArrowLeft: -1,
      ArrowRight: 1,
      ArrowUp: -columns(),
      ArrowDown: columns(),
      Home: -Infinity,
      End: Infinity,
    };
    if (e.key in moves) {
      e.preventDefault();
      const d = moves[e.key];
      select(Number.isFinite(d) ? selected + d : d < 0 ? 0 : entries.length - 1);
    } else if (e.key === "Enter") {
      e.preventDefault();
      if (!e.repeat) open(selected);
    }
  }
</script>

{#snippet openButtons()}
  {#each platform.openModes as mode, i (mode)}
    <button class={{ primary: i === 0 }} onclick={() => app.chooseFolder(mode)} aria-label={openLabel(mode)}>
      <Icon name={mode} />
      <span class={{ long: platform.openModes.length === 1 }}>{openLabel(mode)}</span>
      {#if platform.openModes.length === 1}<span class="short">{t("browser.open")}</span>{/if}
    </button>
  {/each}
{/snippet}

{#snippet tool(image: string, title: string, text: string)}
  <div class="tool">
    <img src={image} alt="" />
    <div>
      <h3>{title}</h3>
      <p>{text}</p>
    </div>
  </div>
{/snippet}

<svelte:window
  onkeydown={onKeydown}
  onresize={() => {
    previewWidth = clampPreview(previewWidth);
    if (showTree) treeWidth = clampTree(treeWidth);
  }}
/>

{#if desktop && (app.home || !app.folder)}
  <StartPage />
{/if}
<div class={["browser", { dragging, desktop, hidden: desktop && (app.home || !app.folder) }]}>
  {#if desktop}
    <OverviewBar bind:thumbSize navigate={(path) => navigate({ path, name: folderName(path) })} />
  {:else}
  <header class="toolbar">
    <Brand />
    {#if app.folder || app.error}
      <span class="divider"></span>
      {@render openButtons()}
    {/if}
    {#if app.folder}
      <div class="folder" title={title}>
        <span class="folder-name">{folderName(title)}</span>
        {#if !app.picked}
          <span class="count">
            {[folderCount && tn("browser.folderCount", folderCount), tn("browser.imageCount", app.images.length)].filter(Boolean).join(" · ")}
          </span>
        {/if}
      </div>
      <label class="slider" title={t("browser.thumbSize")}>
        <span>{t("browser.thumbSize")}</span>
        <input type="range" min="80" max="400" step="10" bind:value={thumbSize} aria-label={t("browser.thumbSize")} />
      </label>
    {/if}
    <LanguageSwitch />
  </header>
  {/if}

  <div class="main" bind:this={main}>
    {#if showTree}
      <aside class="tree" style:width="{treeWidth}px"><FolderTree navigate={(path) => navigate({ path, name: folderName(path) })} /></aside>
      <!-- svelte-ignore a11y_no_static_element_interactions -->
      <div class="splitter" onpointerdown={(e) => startDrag(e, "tree")} title={t("layout.resizeTree")}></div>
    {/if}
    <div class="center">
    <div class={["grid-scroll", { marking: app.marked.size > 0 }]} bind:this={scroll}>
      {#if app.error}
        <p class="empty error">{app.error}</p>
      {:else if !app.folder}
        <div class="start">
          <h2>{platform.kind === "web" ? t("web.start") : t("browser.start")}</h2>
          <div class="open">
            <div class="open-buttons">{@render openButtons()}</div>
            {#if platform.kind === "web"}
              <p>
                {t("web.private")}<br />
                <a href={legalUrl("privacy-photowrench")} target="_blank" rel="noopener">{t("web.privacyPolicy")}</a>
              </p>
            {/if}
          </div>
          <div class="tools">
            {@render tool(edgeStretchImage, t("edgeStretch.title"), t("start.edgeStretch"))}
            {@render tool(centerBloatImage, t("centerBloat.title"), t("start.centerBloat"))}
          </div>
        </div>
      {:else if app.loading}
        <p class="empty">{t("browser.loading")}</p>
      {:else if !entries.length}
        <p class="empty">{t("browser.noImages")}</p>
      {:else}
        <div class="grid" bind:this={grid} style:--thumb="{thumbSize}px" role="listbox" aria-label={app.directories.length ? t("browser.contents") : t("browser.images")}>
          {#each entries as image, i (image.path)}
            <div
              class={["cell", { selected: i === selected }]}
              data-index={i}
              role="option"
              aria-selected={i === selected}
              tabindex="-1"
              onclick={(e) => {
                if (touchScreen && platform.kind === "web") open(i);
                else {
                  select(i);
                  if (e.altKey) app.openViewer();
                }
              }}
              ondblclick={() => open(i)}
              oncontextmenu={(e) => {
                if (!platform.files || !("modified" in image) || app.renaming === image.path) return;
                e.preventDefault();
                select(i);
                void platform.files.popupMenu(app.marked.has(image.name));
              }}
              onkeydown={() => {}}
              title={image.name}
            >
              <div class="thumb">
                {#if "modified" in image && desktop}
                  <div class="frame">
                    <Thumbnail src={imageUrl(image, THUMB)} alt={image.name} />
                    <button
                      class={["mark", { on: app.marked.has(image.name) }]}
                      tabindex="-1"
                      aria-pressed={app.marked.has(image.name)}
                      title={t(app.marked.has(image.name) ? "mark.remove" : "mark.add")}
                      aria-label={t(app.marked.has(image.name) ? "mark.remove" : "mark.add")}
                      onclick={(e) => {
                        e.stopPropagation();
                        e.currentTarget.blur();
                        app.toggleMark(image);
                      }}
                      ondblclick={(e) => e.stopPropagation()}><Icon name="check" size={14} /></button
                    >
                  </div>
                {:else if "modified" in image}
                  <Thumbnail src={imageUrl(image, THUMB)} alt={image.name} />
                {:else}
                  <svg width="70%" viewBox="0 0 96 76" aria-hidden="true">
                    <path class="back" d="M3 15Q3 7 11 7H36L46 16H85Q93 16 93 24V60H3Z"/>
                    <rect x="3" y="21" width="90" height="49" rx="7" class="front"/>
                    {#if image.name === ".."}
                      <path d="M48 59V32M35 45L48 32L61 45" class="arrow" stroke-width="5" stroke-linecap="round" fill="none"/>
                    {/if}
                  </svg>
                {/if}
              </div>
              {#if app.renaming === image.path}
                <!-- svelte-ignore a11y_no_static_element_interactions, a11y_click_events_have_key_events -->
                <div class="name rename" onclick={(e) => e.stopPropagation()} ondblclick={(e) => e.stopPropagation()}>
                  <input
                    value={splitName(image.name)[0]}
                    aria-label={t("rename.label")}
                    spellcheck="false"
                    {@attach editName}
                    onblur={(e) => endRename(e.currentTarget, image.name, true)}
                    onkeydown={(e) => {
                      if (e.isComposing || (e.key !== "Enter" && e.key !== "Escape")) return;
                      e.preventDefault();
                      // Else Enter would also open the image.
                      e.stopPropagation();
                      endRename(e.currentTarget, image.name, e.key === "Enter");
                    }}
                  /><span>{splitName(image.name)[1]}</span>
                </div>
              {:else}
                <div class="name">{image.name}</div>
              {/if}
            </div>
          {/each}
        </div>
      {/if}
    </div>

    {#if desktop}
      {#if app.marked.size}<MarkBar />{/if}
      <Toast />
    {/if}
    </div>

    {#if app.folder && showInfo}
      <!-- svelte-ignore a11y_no_static_element_interactions -->
      <div class="splitter" onpointerdown={(e) => startDrag(e, "preview")} title={t("browser.resizePreview")}></div>
  
      <aside class="preview" style:width="{previewWidth}px">
        {#if app.directoryIndex !== null}
          <p class="empty">{app.directories[app.directoryIndex]?.name}</p>
        {:else if app.current}
          <Preview entry={app.current} />
        {:else}
          <p class="empty">{t("browser.noSelection")}</p>
        {/if}
      </aside>
    {/if}
  </div>
</div>

<style>
  .browser {
    display: flex;
    flex-direction: column;
    height: 100%;
  }
  .browser.hidden {
    display: none;
  }
  .browser.dragging {
    cursor: col-resize;
    user-select: none;
  }
  .divider {
    width: 1px;
    height: 32px;
    background: var(--border);
  }
  .folder {
    flex: 1 1 120px;
    min-width: 0;
    line-height: 1.3;
  }
  .folder-name {
    display: block;
    font-size: 16px;
    font-weight: 650;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .count {
    color: var(--muted);
  }
  .slider {
    display: flex;
    align-items: center;
    gap: 10px;
    margin-left: auto;
    font-size: 14px;
    color: var(--muted);
  }
  .slider input {
    width: 150px;
    margin: 0;
  }
  @media (max-width: 1200px) {
    .slider span {
      display: none;
    }
  }
  /* Narrow windows: only the icon. */
  @media (min-width: 701px) and (max-width: 920px) {
    .toolbar :global(.brand .name) {
      display: none;
    }
  }
  .short {
    display: none;
  }
  .main {
    position: relative;
    flex: 1;
    display: flex;
    min-height: 0;
  }
  .center {
    position: relative;
    flex: 1;
    min-width: 0;
    container-type: inline-size;
  }
  .grid-scroll {
    height: 100%;
    overflow-y: auto;
  }
  /* Space for the actions floating over the overview. */
  .grid-scroll.marking {
    box-sizing: border-box;
    padding-bottom: 76px;
    scroll-padding-bottom: 76px;
  }
  .tree {
    flex: none;
    background: var(--panel);
  }
  .grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, var(--thumb));
    justify-content: space-evenly;
    gap: 14px 10px;
    padding: 14px;
  }
  .cell {
    width: var(--thumb);
    border-radius: 6px;
    padding: 6px;
    cursor: default;
    outline: none;
  }
  .cell.selected {
    background: var(--selection);
  }
  .thumb {
    width: 100%;
    aspect-ratio: 1;
    display: flex;
    align-items: center;
    justify-content: center;
  }
  .back {
    fill: #559acc;
  }
  .front {
    fill: #85c8f5;
  }
  .arrow {
    stroke: #225179;
  }
  .desktop .back {
    fill: #4a4a51;
  }
  .desktop .front {
    fill: #5d5d66;
  }
  .desktop .arrow {
    stroke: var(--bg);
  }
  .desktop .grid {
    gap: 16px 12px;
    padding: 18px;
  }
  .frame {
    position: relative;
    display: flex;
  }
  .frame :global(img) {
    max-width: calc(var(--thumb) - 12px);
    max-height: calc(var(--thumb) - 12px);
    border-radius: 7px;
  }
  .desktop .cell.selected {
    background: none;
  }
  .desktop .cell.selected .frame :global(img) {
    box-shadow:
      0 0 0 3px var(--bg),
      0 0 0 6px var(--accent);
  }
  .desktop .cell.selected .thumb > svg {
    border-radius: 12px;
    box-shadow: 0 0 0 3px var(--accent);
    background: var(--selection);
  }
  .mark {
    position: absolute;
    top: 7px;
    right: 7px;
    display: flex;
    align-items: center;
    justify-content: center;
    box-sizing: border-box;
    width: 26px;
    height: 26px;
    padding: 0;
    border: 2px solid #ffffffc0;
    border-radius: 50%;
    background: #0006;
    color: transparent;
    opacity: 0;
  }
  .mark :global(svg) {
    stroke-width: 3.2;
  }
  .cell:hover .mark,
  .mark.on {
    opacity: 1;
  }
  .mark:hover:not(.on) {
    background: #0009;
    color: #ffffffc0;
  }
  .mark.on,
  .mark.on:hover:not(:disabled) {
    border-color: var(--accent);
    background: var(--accent);
    color: var(--on-accent);
  }
  .name {
    margin-top: 6px;
    font-size: 12px;
    text-align: center;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    color: var(--muted);
  }
  .cell.selected .name {
    color: var(--text);
  }
  .rename {
    display: flex;
    align-items: center;
  }
  .rename input {
    flex: 1;
    min-width: 0;
    box-sizing: border-box;
    margin: -3px 0;
    padding: 2px 4px;
    border: 1px solid var(--accent);
    border-radius: 4px;
    font: inherit;
    color: var(--text);
    background: var(--bg);
    outline: none;
  }
  .splitter {
    width: 6px;
    margin: 0 -2px;
    cursor: col-resize;
    position: relative;
    z-index: 1;
    flex: none;
  }
  .splitter::after {
    content: "";
    position: absolute;
    inset: 0 2px;
    background: var(--border);
  }
  .splitter:hover::after,
  .dragging .splitter::after {
    background: var(--accent);
  }
  .preview {
    flex: none;
    overflow-y: auto;
    background: var(--panel);
  }
  .empty {
    color: var(--muted);
    text-align: center;
    padding: 40px 20px;
  }
  .start {
    display: flex;
    flex-direction: column;
    justify-content: center;
    gap: 24px;
    box-sizing: border-box;
    min-height: 100%;
    max-width: 984px;
    margin: 0 auto;
    padding: 32px;
  }
  .start h2 {
    margin: 0;
    font-size: 44px;
    line-height: 1.1;
    letter-spacing: -0.025em;
    text-wrap: balance;
  }
  .start p {
    margin: 0;
    font-size: 15px;
    line-height: 1.45;
    color: var(--muted);
  }
  .open {
    display: flex;
    flex-direction: column;
    gap: 24px;
  }
  .open a {
    color: inherit;
    text-underline-offset: 3px;
  }
  .open a:hover {
    color: var(--accent);
  }
  .open-buttons {
    display: flex;
    flex-wrap: wrap;
    gap: 12px;
  }
  .open-buttons button {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 8px;
    height: 52px;
    padding: 0 24px;
    border-radius: 12px;
    font-size: 17px;
  }
  .tools {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(300px, 1fr));
    gap: 32px;
    margin-top: 20px;
    padding-top: 36px;
    border-top: 1px solid var(--border);
  }
  .tool {
    display: flex;
    align-items: center;
    gap: 16px;
  }
  .tool img {
    flex: none;
    width: 168px;
    height: 112px;
    border-radius: 14px;
  }
  .tool h3 {
    margin: 0 0 4px;
    font-size: 16px;
    font-weight: 650;
  }
  /* Phones: grid only (no preview column), thumbnails fill the width. */
  @media (max-width: 700px) {
    .toolbar :global(.brand) {
      flex: 1 0 auto;
    }
    .toolbar .long,
    .divider,
    .slider,
    .splitter,
    .preview {
      display: none;
    }
    .toolbar .short {
      display: inline;
    }
    .folder {
      display: flex;
      flex: 1 1 60%; /* a row of its own, with the language switch */
      align-items: baseline;
      gap: 10px;
    }
    /* Start page: the open button is at the bottom, within reach of the thumb. */
    .start {
      justify-content: flex-start;
      gap: 32px;
      padding: 32px 24px 28px;
    }
    .start h2 {
      font-size: 30px;
    }
    .open {
      order: 1;
      gap: 16px;
      margin-top: auto;
      text-align: center;
    }
    .open-buttons button {
      flex: 1 1 100%;
      height: 56px;
      font-size: 18px;
    }
    .tools {
      grid-template-columns: 1fr;
      margin: 0;
      padding: 0;
      border: 0;
    }
    .tool img {
      width: 132px;
      height: 88px;
    }
    .grid {
      grid-template-columns: repeat(auto-fill, minmax(100px, 1fr));
      gap: 6px;
      padding: 8px;
    }
    .cell {
      width: auto;
      padding: 3px;
    }
  }
  .empty.error {
    color: var(--danger);
  }
</style>
