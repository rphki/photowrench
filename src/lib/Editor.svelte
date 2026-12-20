<script lang="ts">
  import { FULL, PREVIEW, imageUrl } from "./api";
  import { app } from "./state.svelte";
  import ProgressiveImage from "./ProgressiveImage.svelte";

  const isDev = import.meta.env.DEV;

  // Nachbarbilder vorladen, damit das Blättern flüssig ist.
  $effect(() => {
    for (const d of [1, -1]) {
      const neighbour = app.images[app.selected + d];
      if (neighbour) new Image().src = imageUrl(neighbour, FULL);
    }
  });

  function onKeydown(e: KeyboardEvent) {
    if (app.view !== "edit") return;
    if ((e.target as HTMLElement)?.tagName === "INPUT") return;
    if (e.key === "ArrowLeft") {
      e.preventDefault();
      app.step(-1);
    } else if (e.key === "ArrowRight") {
      e.preventDefault();
      app.step(1);
    } else if (e.key === "Escape") {
      e.preventDefault();
      app.closeEditor();
    }
  }
</script>

<svelte:window onkeydown={onKeydown} />

<div class="editor">
  <header class="toolbar">
    <button onclick={() => app.closeEditor()} title="Zurück zur Übersicht (Esc)">‹ Übersicht</button>
    <span class="spacer"></span>
    <button onclick={() => app.step(-1)} disabled={app.selected === 0} title="Vorheriges Bild (←)">◀</button>
    <span class="title">
      {app.current?.name}
      {#if app.dirty}<span class="dirty" title="Ungesicherte Änderungen">●</span>{/if}
      <span class="pos">{app.selected + 1} / {app.images.length}</span>
    </span>
    <button onclick={() => app.step(1)} disabled={app.selected >= app.images.length - 1} title="Nächstes Bild (→)">▶</button>
    <span class="spacer"></span>
  </header>

  <div class="body">
    <div class="stage">
      {#if app.current}
        <ProgressiveImage
          low={imageUrl(app.current, PREVIEW)}
          high={imageUrl(app.current, FULL)}
          alt={app.current.name}
          fit="contain"
        />
      {/if}
    </div>

    <aside class="panel">
      <h2>Korrekturen</h2>
      <p class="hint">Die Volume-Deformation-Korrektur kommt im nächsten Schritt.</p>
      {#if isDev}
        <label class="devtool">
          <input type="checkbox" bind:checked={app.dirty} />
          Test: als geändert markieren
        </label>
      {/if}
    </aside>
  </div>
</div>

<style>
  .editor {
    display: flex;
    flex-direction: column;
    height: 100%;
  }
  .toolbar {
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 8px 12px;
    border-bottom: 1px solid var(--border);
    background: var(--panel);
  }
  .spacer {
    flex: 1;
  }
  .title {
    font-weight: 600;
    min-width: 200px;
    text-align: center;
  }
  .pos {
    color: var(--muted);
    font-weight: normal;
    margin-left: 8px;
  }
  .dirty {
    color: var(--accent);
    margin-left: 4px;
  }
  .body {
    flex: 1;
    display: flex;
    min-height: 0;
  }
  .stage {
    flex: 1;
    position: relative;
    margin: 16px;
    min-width: 0;
  }
  .panel {
    width: 280px;
    flex: none;
    border-left: 1px solid var(--border);
    background: var(--panel);
    padding: 12px 16px;
  }
  h2 {
    font-size: 13px;
    text-transform: uppercase;
    letter-spacing: 0.05em;
    color: var(--muted);
    margin: 4px 0 12px;
  }
  .hint {
    color: var(--muted);
    font-size: 12px;
  }
  .devtool {
    display: flex;
    gap: 6px;
    align-items: center;
    margin-top: 24px;
    font-size: 12px;
    color: var(--muted);
  }
</style>
