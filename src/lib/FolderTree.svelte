<script lang="ts">
  /** Folder tree beside the overview (desktop). Folders are read when they are unfolded. */
  import { onMount, tick, untrack } from "svelte";
  import { SvelteMap, SvelteSet } from "svelte/reactivity";
  import { platform } from "./api";
  import type { Directory, TreeRoot } from "./platform/types";
  import { isWithin } from "./paths";
  import { app } from "./state.svelte";
  import Icon from "./Icon.svelte";
  import { t } from "./i18n";

  let { navigate }: { navigate: (path: string) => void } = $props();

  let roots = $state.raw<TreeRoot[]>([]);
  const children = new SvelteMap<string, Directory[]>();
  /** Rows are told apart by their root, as one folder can be below several. */
  const open = new SvelteSet<string>();
  let list: HTMLElement;

  /** How often to look for drives that were plugged in or removed. */
  const DRIVES_INTERVAL_MS = 2000;

  onMount(() => {
    let known: string | undefined;
    let busy = false;
    async function refresh() {
      // A slow drive must not pile up requests.
      if (busy) return;
      busy = true;
      try {
        const drives = (await platform.files!.drives()).join("\n");
        if (drives !== known) {
          show(await platform.files!.treeRoots());
          known = drives;
        }
      } catch (e) {
        console.error(e);
      } finally {
        busy = false;
      }
    }
    void refresh();
    const timer = setInterval(refresh, DRIVES_INTERVAL_MS);
    return () => clearInterval(timer);
  });

  function show(found: TreeRoot[]) {
    // Another drive can get the same path later, so forget what was on a removed one.
    for (const { path } of roots.filter((root) => !found.some((r) => r.path === root.path))) {
      for (const id of [...open]) if (id.startsWith(rowId(path, ""))) open.delete(id);
      for (const folder of [...children.keys()]) if (isWithin(folder, path)) children.delete(folder);
    }
    roots = found;
  }

  const rowId = (root: string, path: string) => `${root}|${path}`;
  const isOpen = (root: string, path: string) => open.has(rowId(root, path));
  const isCurrent = (root: string, path: string) => path === app.folder && root === home;

  async function read(path: string) {
    try {
      children.set(path, await platform.files!.subfolders(path));
    } catch {
      // No access, or gone meanwhile.
      children.set(path, []);
    }
  }

  function toggle(root: string, path: string) {
    const id = rowId(root, path);
    if (open.delete(id)) return;
    open.add(id);
    void read(path);
  }

  /** Path of the closest root, the opened folder shows up below it. */
  const home = $derived.by(() => {
    const folder = app.folder;
    if (!folder) return null;
    return roots.filter((r) => isWithin(folder, r.path)).sort((a, b) => b.path.length - a.path.length)[0]?.path ?? null;
  });

  let revealed = { folder: "", root: "" };
  $effect(() => {
    const folder = app.folder;
    if (!folder || !home) return;
    // The drive of the opened folder was removed: do not unfold the way to it below "/".
    if (folder === revealed.folder && home.length < revealed.root.length) return;
    const root = home;
    revealed = { folder, root };
    // It reads folders, and would start again each time if it does not find the opened one.
    void untrack(() => reveal(folder, root));
  });

  async function reveal(folder: string, root: string) {
    let path = root;
    while (path !== folder) {
      if (!children.get(path)?.some((d) => isWithin(folder, d.path))) await read(path);
      if (app.folder !== folder) return;
      open.add(rowId(root, path));
      const next = children.get(path)?.find((d) => isWithin(folder, d.path));
      // Hidden folders are not listed.
      if (!next) return;
      path = next.path;
    }
    await tick();
    list.querySelector("[aria-current]")?.scrollIntoView({ block: "nearest" });
  }

  // The overview knows the current subfolders, also after a change.
  $effect(() => {
    if (app.folder) children.set(app.folder, app.directories.filter((d) => d.name !== ".."));
  });

  function rootName(root: TreeRoot): string {
    return root.kind ? t(`tree.${root.kind}`) : root.name;
  }

  /** After a click the keys belong to the overview again; with the keyboard the focus stays. */
  function clicked(e: MouseEvent) {
    if (e.detail) (e.currentTarget as HTMLElement).blur();
  }
</script>

{#snippet row(root: string, dir: Directory, name: string, depth: number)}
  <li>
    <div class={["row", { current: isCurrent(root, dir.path) }]} style:padding-left="{4 + depth * 15}px">
      <button
        class={["fold", { unfolded: isOpen(root, dir.path), none: children.get(dir.path)?.length === 0 }]}
        aria-expanded={isOpen(root, dir.path)}
        aria-label={t(isOpen(root, dir.path) ? "tree.fold" : "tree.unfold", { name })}
        onclick={(e) => {
          clicked(e);
          toggle(root, dir.path);
        }}><Icon name="chevron" size={14} /></button
      >
      <button
        class="name"
        aria-current={isCurrent(root, dir.path) ? "true" : undefined}
        title={name}
        onclick={(e) => {
          clicked(e);
          navigate(dir.path);
        }}
        ondblclick={() => toggle(root, dir.path)}><Icon name="folder" size={17} /><span>{name}</span></button
      >
    </div>
    {#if isOpen(root, dir.path)}
      <ul>
        {#each children.get(dir.path) ?? [] as child (child.path)}
          {@render row(root, child, child.name, depth + 1)}
        {/each}
      </ul>
    {/if}
  </li>
{/snippet}

<nav aria-label={t("tree.title")}>
  <ul class="roots" bind:this={list}>
    {#each roots as root (root.path)}{@render row(root.path, root, rootName(root), 0)}{/each}
  </ul>
  <button
    class="about"
    onclick={(e) => {
      clicked(e);
      app.about = true;
    }}>{t("menu.about", { app: "PhotoWrench" })}</button
  >
  <button class="open" onclick={() => app.chooseFolder()}><Icon name="folder" size={18} />{t("browser.openFolder")}</button>
</nav>

<style>
  nav {
    display: flex;
    flex-direction: column;
    gap: 10px;
    box-sizing: border-box;
    height: 100%;
    padding: 10px;
  }
  ul {
    margin: 0;
    padding: 0;
    list-style: none;
  }
  .roots {
    flex: 1;
    min-height: 0;
    overflow-y: auto;
  }
  .row {
    display: flex;
    align-items: center;
    height: 30px;
    border-radius: 8px;
  }
  .row:hover {
    background: #2a2a2e;
  }
  .row.current {
    background: var(--selection);
  }
  .row button,
  .row button:hover:not(:disabled) {
    background: none;
  }
  .fold {
    display: flex;
    flex: none;
    padding: 5px 4px;
    color: var(--muted);
  }
  .fold.none {
    visibility: hidden;
  }
  .fold :global(svg) {
    transition: transform 0.12s;
  }
  .fold.unfolded :global(svg) {
    transform: rotate(90deg);
  }
  .name {
    display: flex;
    flex: 1;
    align-items: center;
    gap: 7px;
    min-width: 0;
    height: 100%;
    padding: 0 8px 0 2px;
    text-align: left;
  }
  .name :global(svg) {
    color: var(--muted);
  }
  .current .name {
    font-weight: 600;
  }
  .current .name :global(svg) {
    color: var(--accent);
  }
  .name span {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .about,
  .about:hover:not(:disabled) {
    flex: none;
    height: 30px;
    /* No gap to the button below. */
    margin-bottom: -10px;
    padding: 0 8px;
    background: none;
    text-align: left;
  }
  .about:hover:not(:disabled) {
    background: #2a2a2e;
  }
  .open {
    display: flex;
    flex: none;
    align-items: center;
    justify-content: center;
    gap: 8px;
    height: 36px;
    border-radius: 9px;
    background: #2a2a2e;
  }
  @media (prefers-reduced-motion: reduce) {
    .fold :global(svg) {
      transition: none;
    }
  }
</style>
