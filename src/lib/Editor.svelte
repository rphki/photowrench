<script lang="ts">
  import { FULL, PREVIEW, THUMB, imageInfo, imageUrl } from "./api";
  import { app } from "./state.svelte";
  import ProgressiveImage from "./ProgressiveImage.svelte";
  import EdgeStretchCanvas from "./EdgeStretchCanvas.svelte";
  import {
    DEFAULT_FOCAL_LENGTH,
    SLIDER_DEFAULTS,
    renderCorrected,
    sanitized,
    edgeStretchMapping,
    type EdgeStretchMapping,
    type EdgeStretchMode,
  } from "./edgeStretch";

  // Preload neighbouring images so paging is smooth.
  $effect(() => {
    for (const d of [1, -1]) {
      const neighbour = app.images[app.selected + d];
      if (neighbour) new Image().src = imageUrl(neighbour, PREVIEW);
    }
  });

  /** Pixel size of the loaded preview image; its aspect ratio determines the mapping. */
  let size = $state<{ width: number; height: number } | null>(null);

  // Focal length from the EXIF data of the opened image.
  let focalFromExif = $state<boolean | null>(null);
  $effect(() => {
    const entry = app.current;
    if (!entry) return;
    let cancelled = false;
    focalFromExif = null;
    size = null;
    imageInfo(entry.path)
      .then((info) => {
        if (cancelled) return;
        focalFromExif = info.focalLength35mm != null;
        app.edgeStretch.focalLength35mm = info.focalLength35mm ?? DEFAULT_FOCAL_LENGTH;
      })
      .catch(() => {
        if (!cancelled) focalFromExif = false;
      });
    return () => {
      cancelled = true;
    };
  });

  // Fetch the shader constants from the backend whenever a setting changes.
  let mapping = $state<EdgeStretchMapping | null>(null);
  $effect(() => {
    const settings = sanitized($state.snapshot(app.edgeStretch));
    const s = size;
    if (!s || settings.mode === "off") {
      mapping = null;
      return;
    }
    let cancelled = false;
    edgeStretchMapping(settings, s.width, s.height).then((m) => {
      if (!cancelled) mapping = m;
    });
    return () => {
      cancelled = true;
    };
  });

  // Without WebGL2, Rust computes the preview on the CPU.
  let gpu = $state(true);
  let cpuPreview = $state<string | null>(null);
  let cpuBusy = $state(false);
  $effect(() => {
    if (gpu || !app.current) return;
    const settings = sanitized($state.snapshot(app.edgeStretch));
    const path = app.current.path;
    if (settings.mode === "off") {
      cpuPreview = null;
      return;
    }
    let cancelled = false;
    // Wait briefly so not every intermediate slider value gets rendered.
    const timer = setTimeout(async () => {
      cpuBusy = true;
      try {
        const blob = await renderCorrected(path, settings, PREVIEW);
        if (cancelled) return;
        if (cpuPreview) URL.revokeObjectURL(cpuPreview);
        cpuPreview = URL.createObjectURL(blob);
      } catch (e) {
        console.error("Vorschau:", e);
      } finally {
        if (!cancelled) cpuBusy = false;
      }
    }, 150);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  });

  const modes: { value: EdgeStretchMode; label: string; title: string }[] = [
    { value: "off", label: "Aus", title: "Keine Korrektur" },
    {
      value: "horizontal-vertical",
      label: "Horizontal/Vertikal",
      title: "Für Personen und runde Objekte am linken und rechten Rand, z. B. Gruppenfotos",
    },
    { value: "diagonal", label: "Diagonal", title: "Für Motive, die zu den Ecken hin gestreckt sind" },
  ];

  function setMode(mode: EdgeStretchMode) {
    app.edgeStretch.mode = mode;
    app.showOriginal = false;
  }

  function resetSlider(key: keyof typeof SLIDER_DEFAULTS) {
    app.edgeStretch[key] = SLIDER_DEFAULTS[key];
  }

  function onKeydown(e: KeyboardEvent) {
    if (app.view !== "edit") return;
    if ((e.metaKey || e.ctrlKey) && !e.altKey && e.key.toLowerCase() === "s") {
      e.preventDefault();
      app.save();
      return;
    }
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    const target = e.target as HTMLElement;
    if (e.key.toLowerCase() === "c" && app.edgeStretch.mode !== "off" && !(target?.tagName === "INPUT" && (target as HTMLInputElement).type === "number")) {
      e.preventDefault();
      app.showOriginal = !app.showOriginal;
      return;
    }
    // In input fields (sliders included) the arrow keys belong to the field.
    if (target?.tagName === "INPUT") return;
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

  const active = $derived(app.edgeStretch.mode !== "off" && !app.showOriginal);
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
    <button
      class={["compare", { on: app.showOriginal }]}
      onclick={() => (app.showOriginal = !app.showOriginal)}
      disabled={app.edgeStretch.mode === "off"}
      title="Zwischen Korrektur und Original wechseln (C)"
    >
      {app.showOriginal ? "Original" : "Korrigiert"}
    </button>
    <button
      class="save"
      onclick={() => app.save()}
      disabled={app.edgeStretch.mode === "off" || app.saving}
      title="Korrigiertes Bild in voller Auflösung speichern (⌘S)"
    >
      {app.saving ? "Speichere …" : "Speichern …"}
    </button>
  </header>

  <div class="body">
    <div class="stage">
      {#if app.current}
        {#if gpu}
          <!-- After overwriting, `modified` changes: reload the image. -->
          {#key `${app.current.path}|${app.current.modified}`}
            <EdgeStretchCanvas
              src={imageUrl(app.current, PREVIEW)}
              low={imageUrl(app.current, THUMB)}
              alt={app.current.name}
              mapping={active ? mapping : null}
              onsize={(width, height) => (size = { width, height })}
              onunsupported={() => (gpu = false)}
            />
          {/key}
        {:else if active && cpuPreview}
          <ProgressiveImage low={cpuPreview} high={cpuPreview} alt={app.current.name} fit="contain" />
        {:else}
          <ProgressiveImage
            low={imageUrl(app.current, PREVIEW)}
            high={imageUrl(app.current, FULL)}
            alt={app.current.name}
            fit="contain"
          />
        {/if}
        {#if app.showOriginal}<span class="badge">Original</span>{/if}
        {#if !gpu && cpuBusy}<span class="badge busy">Rechne …</span>{/if}
        {#if app.saving}
          <span class="badge busy">Speichere in voller Auflösung …</span>
        {:else if app.notice}
          <span class="badge busy">{app.notice}</span>
        {/if}
      {/if}
    </div>

    <aside class="panel">
      <h2>Edge Stretch Correction</h2>
      <div class="modes" role="radiogroup" aria-label="Korrekturart">
        {#each modes as m (m.value)}
          <button
            role="radio"
            aria-checked={app.edgeStretch.mode === m.value}
            class={{ selected: app.edgeStretch.mode === m.value }}
            title={m.title}
            onclick={() => setMode(m.value)}>{m.label}</button
          >
        {/each}
      </div>

      {#if app.edgeStretch.mode === "horizontal-vertical"}
        <label class="slider">
          <span>Horizontal <output>{app.edgeStretch.horizontal}</output></span>
          <input
            type="range"
            min="0"
            max="200"
            bind:value={app.edgeStretch.horizontal}
            ondblclick={() => resetSlider("horizontal")}
            title="100 erhält die Proportionen. Weniger streckt zum Rand hin, mehr staucht zur Mitte. Doppelklick: zurücksetzen"
          />
        </label>
        <label class="slider">
          <span>Vertikal <output>{app.edgeStretch.vertical}</output></span>
          <input
            type="range"
            min="0"
            max="100"
            bind:value={app.edgeStretch.vertical}
            ondblclick={() => resetSlider("vertical")}
            title="Staucht den Inhalt am Rand vertikal. Doppelklick: zurücksetzen"
          />
        </label>
      {:else if app.edgeStretch.mode === "diagonal"}
        <label class="slider">
          <span>Intensität <output>{app.edgeStretch.diagonal}</output></span>
          <input
            type="range"
            min="0"
            max="200"
            bind:value={app.edgeStretch.diagonal}
            ondblclick={() => resetSlider("diagonal")}
            title="Stärke der Korrektur zu den Ecken hin. Doppelklick: zurücksetzen"
          />
        </label>
      {/if}

      {#if app.edgeStretch.mode !== "off"}
        <label class="check">
          <input type="checkbox" bind:checked={app.edgeStretch.autoCrop} />
          Automatisch zuschneiden
        </label>
      {/if}

      <label class="focal">
        <span>Brennweite (KB-äquivalent)</span>
        <span class="row">
          <input type="number" min="8" max="300" step="1" bind:value={app.edgeStretch.focalLength35mm} /> mm
        </span>
        {#if focalFromExif === false}
          <small class="warn">Keine Angabe in den EXIF-Daten, Wert geschätzt. Bitte prüfen.</small>
        {:else if focalFromExif}
          <small>aus den EXIF-Daten</small>
        {/if}
      </label>

      <p class="hint">
        Korrigiert Weitwinkel-Verzerrungen: Gesichter und runde Objekte am Bildrand wirken nicht mehr
        in die Breite gezogen. Doppelklick auf einen Regler setzt ihn zurück.
      </p>
      {#if !gpu}
        <p class="hint">WebGL2 ist nicht verfügbar, die Vorschau wird auf der CPU gerechnet.</p>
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
    overflow-y: auto;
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
  .save:not(:disabled) {
    border-color: var(--accent);
  }
  .compare.on {
    color: var(--accent);
  }
  .badge {
    position: absolute;
    top: 8px;
    left: 8px;
    padding: 2px 8px;
    border-radius: 4px;
    background: rgba(0, 0, 0, 0.6);
    color: #fff;
    font-size: 12px;
    pointer-events: none;
  }
  .badge.busy {
    left: auto;
    right: 8px;
  }
  .modes {
    display: flex;
    flex-direction: column;
    gap: 4px;
    margin-bottom: 16px;
  }
  .modes button {
    text-align: left;
  }
  .modes button.selected {
    border-color: var(--accent);
    color: var(--accent);
  }
  .slider,
  .focal {
    display: flex;
    flex-direction: column;
    gap: 4px;
    margin-bottom: 14px;
    font-size: 12px;
  }
  .slider span {
    display: flex;
    justify-content: space-between;
  }
  .slider output {
    color: var(--muted);
    font-variant-numeric: tabular-nums;
  }
  .check {
    display: flex;
    gap: 6px;
    align-items: center;
    margin-bottom: 18px;
    font-size: 12px;
  }
  .focal .row {
    display: flex;
    align-items: center;
    gap: 6px;
  }
  .focal input {
    width: 64px;
  }
  small {
    color: var(--muted);
  }
  small.warn {
    color: #ff9f0a;
  }
</style>
