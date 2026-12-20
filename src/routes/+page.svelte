<script lang="ts">
  import { onMount } from "svelte";
  import { getCurrentWindow } from "@tauri-apps/api/window";
  import Browser from "$lib/Browser.svelte";
  import Editor from "$lib/Editor.svelte";
  import { app } from "$lib/state.svelte";

  onMount(() => {
    app.restoreLastFolder();

    // Beim Schließen des Fensters vor ungesicherten Änderungen warnen.
    const unlisten = getCurrentWindow().onCloseRequested(async (event) => {
      if (!(await app.confirmDiscard())) event.preventDefault();
    });

    const onKeydown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "o") {
        e.preventDefault();
        app.chooseFolder();
      }
    };
    window.addEventListener("keydown", onKeydown);

    return () => {
      unlisten.then((f) => f());
      window.removeEventListener("keydown", onKeydown);
    };
  });
</script>

<!-- Die Übersicht bleibt im DOM, damit Scrollposition und geladene Thumbnails erhalten bleiben. -->
<div class={["view", { hidden: app.view !== "browse" }]}><Browser /></div>
{#if app.view === "edit"}
  <div class="view"><Editor /></div>
{/if}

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
  .view {
    position: fixed;
    inset: 0;
  }
  .hidden {
    display: none;
  }
</style>
