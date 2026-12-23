<script lang="ts">
  import { onMount } from "svelte";
  import { asset } from "$app/paths";
  import { platform } from "#lib/api.ts";
  import Browser from "#lib/Browser.svelte";
  import Viewer from "#lib/Viewer.svelte";
  import Dialog from "#lib/Dialog.svelte";
  import Editor from "#lib/Editor.svelte";
  import UpdateHint from "#lib/UpdateHint.svelte";
  import { app } from "#lib/state.svelte.ts";

  onMount(() => {
    app.startup();

    // Warn about unsaved changes when the window is closed.
    const unlisten = platform.onCloseRequested({ dirty: () => app.dirty, confirm: () => app.confirmDiscard() });

    const onKeydown = (e: KeyboardEvent) => {
      if (app.viewer || document.querySelector("dialog[open]")) return;
      if (e.key === " " && platform.enterViewer && app.current && !e.metaKey && !e.ctrlKey && !e.altKey &&
          !(e.target as HTMLElement)?.closest("input, button, textarea, select, [contenteditable]")) {
        e.preventDefault();
        if (!e.repeat) app.openViewer();
        return;
      }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "o") {
        e.preventDefault();
        app.chooseFolder();
      }
    };
    window.addEventListener("keydown", onKeydown);

    return () => {
      unlisten();
      window.removeEventListener("keydown", onKeydown);
    };
  });
</script>

<svelte:head>
  {#if platform.kind === "web"}
    <link rel="manifest" href={asset("manifest.webmanifest")} />
    <link rel="apple-touch-icon" href={asset("pwa/apple-touch-icon.png")} />
    <meta name="theme-color" content="#1c1c1e" />
    <meta name="apple-mobile-web-app-title" content="PhotoWrench" />
    <meta name="description" content="Corrects wide-angle distortion, perspective and bulged selfie faces, on your device." />
  {/if}
</svelte:head>

<!-- The overview stays in the DOM so the scroll position and loaded thumbnails are kept. -->
<div class="root">
  <div class="views">
    <div class={["view", { hidden: app.view !== "browse" }]}><Browser /></div>
    {#if app.view === "edit"}
      <div class="view"><Editor /></div>
    {/if}
  </div>
  <UpdateHint />
</div>
{#if app.viewer}<Viewer />{/if}
<Dialog />

<style>
  :global(:root) {
    --bg: #1c1c1e;
    --panel: #242426;
    --border: #3a3a3c;
    --text: #e8e8ea;
    --muted: #9a9aa0;
    --accent: #0a84ff;
    --selection: rgba(10, 132, 255, 0.35);
    --placeholder: #2c2c2e;
    --danger: #ff6b6b;
    color-scheme: dark;
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", system-ui, sans-serif;
    font-size: 13px;
    color: var(--text);
    background: var(--bg);
  }
  :global(html, body) {
    margin: 0;
    height: 100%;
    overflow: hidden;
  }
  :global(button) {
    font: inherit;
    color: var(--text);
    background: #3a3a3c;
    border: 1px solid #4a4a4e;
    border-radius: 6px;
    padding: 4px 12px;
  }
  :global(button:hover:not(:disabled)) {
    background: #48484c;
  }
  :global(button:disabled) {
    opacity: 0.4;
  }
  .root {
    position: fixed;
    inset: 0;
    display: flex;
    flex-direction: column;
  }
  .views {
    position: relative;
    flex: 1;
    min-height: 0;
  }
  .view {
    position: absolute;
    inset: 0;
  }
  .hidden {
    display: none;
  }
</style>
