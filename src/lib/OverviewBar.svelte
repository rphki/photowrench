<script lang="ts">
  /** Header of the overview in the desktop app. */
  import { asset } from "$app/paths";
  import { sortKeys, type SortKey } from "./imageSort";
  import { ancestors } from "./paths";
  import { app } from "./state.svelte";
  import { layout } from "./layout.svelte";
  import Icon from "./Icon.svelte";
  import { t, tn } from "./i18n";

  let { thumbSize = $bindable(), navigate }: { thumbSize: number; navigate: (path: string) => void } = $props();

  const crumbs = $derived(app.folder ? ancestors(app.folder).slice(-3) : []);
</script>

<header class="bar">
  <button class="icon home" onclick={() => (app.home = true)} title={t("start.title")} aria-label={t("start.title")}>
    <img src={asset("pwa/header-icon.png")} alt="" draggable="false" />
  </button>
  <button
    class={["icon", { on: layout.shown.tree }]}
    onclick={() => layout.toggle("tree")}
    aria-pressed={layout.shown.tree}
    title={t("layout.tree")}
    aria-label={t("layout.tree")}><Icon name="sidebarLeft" /></button
  >
  <nav title={app.folder}>
    {#each crumbs as crumb, i (crumb.path)}
      {#if i}<Icon name="chevron" size={14} />{/if}
      {#if i < crumbs.length - 1}
        <button onclick={() => navigate(crumb.path)}>{crumb.name}</button>
      {:else}
        <strong aria-current="page">{crumb.name}</strong>
      {/if}
    {/each}
  </nav>
  <span class="count">{tn("browser.imageCount", app.images.length)}</span>
  <span class="spacer"></span>
  <select
    aria-label={t("sort.by")}
    title={t("sort.by")}
    value={app.sort.key}
    onchange={(e) => {
      const select = e.currentTarget;
      app.setSort({ ...app.sort, key: select.value as SortKey });
      // Give the arrow keys back to the overview, once the closing menu has returned the focus.
      setTimeout(() => select.blur(), 100);
    }}
  >
    {#each sortKeys as key (key)}<option value={key}>{t(`sort.${key}`)}</option>{/each}
  </select>
  <button
    class="icon"
    onclick={() => app.setSort({ ...app.sort, descending: !app.sort.descending })}
    title={t(app.sort.descending ? "sort.descending" : "sort.ascending")}
    aria-label={t(app.sort.descending ? "sort.descending" : "sort.ascending")}
    ><Icon name={app.sort.descending ? "descending" : "ascending"} /></button
  >
  <label class="size" title={t("browser.thumbSize")}>
    <Icon name="grid" size={15} />
    <input type="range" min="80" max="400" step="10" bind:value={thumbSize} aria-label={t("browser.thumbSize")} />
  </label>
  <button class="arrange" onclick={() => app.arrange("all")} disabled={!app.total} title={t("arrange.title")}>
    <Icon name="order" size={18} /><span>{t("arrange.open")}</span>
  </button>
  <button
    class="icon"
    onclick={() => app.openViewer()}
    disabled={!app.current}
    title={t("layout.viewer")}
    aria-label={t("layout.viewer")}><Icon name="fullscreen" /></button
  >
  <button
    class={["icon", { on: layout.shown.info }]}
    onclick={() => layout.toggle("info")}
    aria-pressed={layout.shown.info}
    title={t("layout.info")}
    aria-label={t("layout.info")}><Icon name="sidebarRight" /></button
  >
</header>

<style>
  .home img {
    display: block;
    width: 28px;
    height: 28px;
  }
  nav {
    display: flex;
    flex: 0 1 auto;
    align-items: center;
    gap: 2px;
    min-width: 60px;
    margin-left: 4px;
    overflow: hidden;
    color: var(--muted);
    white-space: nowrap;
  }
  nav button {
    flex: 0 1 auto;
    overflow: hidden;
    padding: 0 6px;
    color: var(--muted);
    text-overflow: ellipsis;
  }
  strong {
    overflow: hidden;
    padding: 0 6px;
    font-weight: 600;
    color: var(--text);
    text-overflow: ellipsis;
  }
  .count {
    flex: none;
    color: var(--muted);
  }
  .size {
    display: flex;
    align-items: center;
    gap: 8px;
    margin: 0 8px;
    color: var(--muted);
  }
  .size input {
    width: 110px;
    margin: 0;
  }
  @media (max-width: 1150px) {
    .arrange span,
    .count {
      display: none;
    }
  }
  @media (max-width: 920px) {
    .size input {
      width: 70px;
    }
  }
</style>
