<script lang="ts">
  import { onMount } from "svelte";
  import { FULL, PREVIEW, imageUrl, platform } from "#lib/api.ts";
  import { app } from "#lib/state.svelte.ts";
  import { t } from "#lib/i18n/index.ts";

  let dialog: HTMLDialogElement;
  let idle = $state(false);
  let timer: ReturnType<typeof setTimeout>;
  let paging = false;
  let closing = false;
  let restore: Promise<() => Promise<void>>;
  let loaded = $state("");
  let failed = $state("");
  const entry = $derived(app.current);
  const original = $derived(entry ? imageUrl(entry, FULL) + "&original=1" : "");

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
    paging = true;
    try {
      if (app.view === "edit") await app.step(delta);
      else app.select(app.selected + delta);
    } finally {
      paging = false;
    }
  }

  function keydown(e: KeyboardEvent) {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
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
    wake();
    restore = platform.enterViewer!().catch((error) => {
      console.error(error);
      return async () => {};
    });
    return () => clearTimeout(timer);
  });
</script>

<svelte:window onkeydown={keydown} />
<dialog bind:this={dialog} class={{ idle }} aria-label={entry?.name} onpointermove={wake}
  oncancel={(e) => { e.preventDefault(); void close(); }}>
  {#if entry}
    {#key original}
      {#if failed === original}
        <p>{t("image.cannotDisplay")}</p>
      {:else}
        {#if loaded !== original}
          <img src={imageUrl(entry, PREVIEW)} alt="" draggable="false" />
        {/if}
        <img src={original} alt={entry.name} draggable="false" onload={(e) => (loaded = e.currentTarget.getAttribute("src")!)}
          onerror={(e) => (failed = e.currentTarget.getAttribute("src")!)} />
      {/if}
    {/key}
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
    user-select: none;
  }
  dialog[open] {
    display: grid;
    place-items: center;
  }
  dialog.idle {
    cursor: none;
  }
  img {
    position: absolute;
    width: 100%;
    height: 100%;
    object-fit: contain;
  }
</style>
