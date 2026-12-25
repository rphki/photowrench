<script lang="ts">
  import { FULL, PREVIEW, THUMB, imageInfo, imageUrl, platform } from "./api";
  import { layout } from "./layout.svelte";
  import { app, touchScreen } from "./state.svelte";
  import Brand from "./Brand.svelte";
  import Icon from "./Icon.svelte";
  import ProgressiveImage from "./ProgressiveImage.svelte";
  import CorrectionCanvas from "./CorrectionCanvas.svelte";
  import GuideLines from "./GuideLines.svelte";
  import FaceEditor from "./FaceEditor.svelte";
  import { t, tn } from "./i18n";
  import { features } from "./features";
  import centerBloatImage from "./assets/center-bloat.svg";
  import edgeStretchImage from "./assets/edge-stretch.svg";
  import {
    DEFAULT_FOCAL_LENGTH,
    EDGE_STRETCH_DEFAULTS,
    PERSPECTIVE_DEFAULTS,
    PERSPECTIVE_RANGES,
    DISTANCE_RANGE,
    STRENGTH_DEFAULT,
    correctionMapping,
    detectFaces,
    renderCorrected,
    sanitized,
    solvePerspective,
    type CorrectionMapping,
    type EdgeStretchMode,
    type LineKind,
    type PerspectiveSettings,
  } from "./correction";

  /** The desktop app has a slim header, a filmstrip and tools with a picture and a switch. */
  const desktop = platform.files !== null;
  /** Images in the filmstrip on each side of the opened one. */
  const STRIP = 12;
  const stripStart = $derived(Math.max(0, app.selected - STRIP));
  const strip = $derived(app.images.slice(stripStart, app.selected + STRIP + 1));

  /** Keeps the opened image in the middle of the filmstrip where possible. */
  function centered(node: HTMLElement) {
    $effect(() => {
      const current = node.children[app.selected - stripStart] as HTMLElement | undefined;
      if (current) node.scrollLeft = current.offsetLeft - (node.clientWidth - current.clientWidth) / 2;
    });
  }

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
        app.settings.focalLength35mm = info.focalLength35mm ?? DEFAULT_FOCAL_LENGTH;
      })
      .catch(() => {
        if (!cancelled) focalFromExif = false;
      });
    return () => {
      cancelled = true;
    };
  });

  // Fetch the shader constants from the core whenever a setting changes.
  let mapping = $state<CorrectionMapping | null>(null);
  $effect(() => {
    const settings = sanitized($state.snapshot(app.settings));
    const s = size;
    if (!s || !app.active) {
      mapping = null;
      return;
    }
    let cancelled = false;
    correctionMapping(settings, s.width, s.height).then((m) => {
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
    const settings = sanitized($state.snapshot(app.settings));
    const path = app.current.path;
    if (!app.active) {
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
        console.error("Preview:", e);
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
    { value: "off", label: t("edgeStretch.mode.off"), title: t("edgeStretch.mode.offTitle") },
    { value: "horizontal-vertical", label: t("edgeStretch.mode.hv"), title: t("edgeStretch.mode.hvTitle") },
    { value: "diagonal", label: t("edgeStretch.mode.diagonal"), title: t("edgeStretch.mode.diagonalTitle") },
  ];

  function setMode(mode: EdgeStretchMode) {
    app.settings.edgeStretch.mode = mode;
    app.showOriginal = false;
  }

  function toggleEdgeStretch(on: boolean) {
    setMode(on ? "horizontal-vertical" : "off");
  }

  function resetSlider(key: keyof typeof EDGE_STRETCH_DEFAULTS) {
    app.settings.edgeStretch[key] = EDGE_STRETCH_DEFAULTS[key];
  }

  const perspectiveSliders: { key: keyof PerspectiveSettings; step: number; unit?: string }[] = [
    { key: "vertical", step: 0.1 },
    { key: "horizontal", step: 0.1 },
    { key: "rotation", step: 0.1, unit: "°" },
    { key: "aspect", step: 1 },
  ];

  /** A perspective slider moved by hand: the lines no longer describe the settings. */
  function perspectiveEdited(key: keyof PerspectiveSettings) {
    if (key !== "aspect" && app.lines.length > 0) app.linesApplied = false;
    app.showOriginal = false;
  }

  function resetPerspectiveSlider(key: keyof PerspectiveSettings) {
    app.settings.perspective[key] = PERSPECTIVE_DEFAULTS[key];
    perspectiveEdited(key);
  }

  function toggleLineMode(kind: LineKind) {
    app.lineMode = app.lineMode === kind ? null : kind;
    app.faceMode = false;
    app.showOriginal = false;
  }

  // Center Bloat Correction: detect faces the first time it is switched on for an image.
  let detecting = $state(false);
  let detectError = $state<string | null>(null);

  async function runDetection() {
    const entry = app.current;
    if (!entry) return;
    detecting = true;
    detectError = null;
    try {
      const faces = await detectFaces(entry.path);
      if (app.current?.path !== entry.path) return;
      app.settings.centerBloat.faces = faces;
      app.facesDetected = true;
      app.faceMode = true;
      app.lineMode = null;
    } catch (e) {
      detectError = e instanceof Error ? e.message : String(e);
    } finally {
      detecting = false;
    }
  }

  function toggleCenterBloat(enabled: boolean) {
    app.settings.centerBloat.enabled = enabled;
    app.showOriginal = false;
    if (enabled && !app.facesDetected) runDetection();
    if (!enabled) app.faceMode = false;
  }

  function toggleFaceMode() {
    app.faceMode = !app.faceMode;
    app.lineMode = null;
    app.showOriginal = false;
  }

  /** Distance shown on the slider: the set value, or the estimate for the first face. */
  const estimatedDistance = $derived(mapping?.faces[0]?.distanceCm);

  let guideLines = $state<{ cancel: () => boolean } | null>(null);

  /** Computes the perspective from the guide lines. */
  async function applyLines() {
    const s = size;
    if (!s) return;
    const settings = sanitized($state.snapshot(app.settings));
    const lines = $state.snapshot(app.lines);
    try {
      const solved = await solvePerspective(lines, s.width, s.height, settings);
      app.settings.perspective = { ...app.settings.perspective, ...solved };
      app.linesApplied = true;
    } catch (e) {
      console.error("Perspective:", e);
    }
  }

  function resetLines() {
    app.lines = [];
    app.linesApplied = true;
    app.settings.perspective = { ...app.settings.perspective, vertical: 0, horizontal: 0, rotation: 0 };
  }

  type Tool = "edgeStretch" | "perspective" | "centerBloat";
  /** Pictures of the problem each tool corrects, shown in its help. */
  const helpImages: Partial<Record<Tool, string>> = { edgeStretch: edgeStretchImage, centerBloat: centerBloatImage };
  let panel: HTMLElement | undefined = $state();
  let helpDialog: HTMLDialogElement;
  let help = $state<{ tool: Tool; button: HTMLButtonElement } | null>(null);

  function positionHelp() {
    if (!help) return;
    if (!panel) return;
    const bounds = panel.getBoundingClientRect();
    const button = help.button;
    helpDialog.style.left = `${bounds.left}px`;
    helpDialog.style.width = `${bounds.width}px`;
    // Scroll just enough to fit the help below its trigger, keeping the heading visible.
    const rect = button.getBoundingClientRect();
    helpDialog.style.maxHeight = "none";
    const height = helpDialog.getBoundingClientRect().height;
    const overflow = rect.bottom + 8 + height - bounds.bottom;
    panel.scrollTop += Math.min(rect.top - bounds.top - 8, Math.max(0, Math.ceil(overflow)));
    // In a panel that is too low for the help (phones), let it reach up over the image.
    const top = Math.min(button.getBoundingClientRect().bottom + 8, Math.max(8, bounds.bottom - height));
    helpDialog.style.top = `${top}px`;
    helpDialog.style.maxHeight = `${bounds.bottom - top}px`;
  }

  $effect(() => {
    if (help) {
      helpDialog.showModal();
      positionHelp();
    }
  });

  function onKeydown(e: KeyboardEvent) {
    if (helpDialog.open || app.viewer) return;
    if (app.view !== "edit") return;
    if ((e.metaKey || e.ctrlKey) && !e.altKey && e.key.toLowerCase() === "s") {
      e.preventDefault();
      app.save();
      return;
    }
    if (desktop && (e.metaKey || e.ctrlKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === "i") {
      e.preventDefault();
      layout.toggle("tools");
      return;
    }
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    const target = e.target as HTMLElement;
    if (e.key === "Escape" && app.lineMode) {
      e.preventDefault();
      if (!guideLines?.cancel()) app.lineMode = null;
      return;
    }
    if (e.key === "Escape" && app.faceMode) {
      e.preventDefault();
      app.faceMode = false;
      return;
    }
    if (e.key.toLowerCase() === "c" && app.active && !(target?.tagName === "INPUT" && (target as HTMLInputElement).type === "number")) {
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

  // Touch: hold the compare button to see the original, swipe the image to page.
  let holding = false;
  function compareDown(e: PointerEvent) {
    holding = e.pointerType === "touch" && app.active;
    if (holding) app.showOriginal = true;
  }
  function compareUp() {
    if (holding) app.showOriginal = false;
  }
  function compareClick() {
    if (holding) holding = false;
    else app.showOriginal = !app.showOriginal;
  }

  let swipe: { x: number; y: number; id: number } | null = null;
  function swipeStart(e: PointerEvent) {
    swipe = e.pointerType === "touch" && !app.lineMode && !app.faceMode ? { x: e.clientX, y: e.clientY, id: e.pointerId } : null;
  }
  function swipeEnd(e: PointerEvent) {
    if (!swipe || e.pointerId !== swipe.id) return;
    const dx = e.clientX - swipe.x;
    const dy = e.clientY - swipe.y;
    swipe = null;
    if (Math.abs(dx) > 60 && Math.abs(dx) > 2 * Math.abs(dy)) app.step(dx < 0 ? 1 : -1);
  }

  const saveShortcut = /Mac|iPhone|iPad/.test(navigator.userAgent) ? "⌘S" : "Ctrl+S";

  /** The corrected image is shown (not the original, not the guide line editor). */
  /** Faces or guide lines are being edited: the preview shows the original, so sliders have no effect. */
  const overlayMode = $derived(app.faceMode || app.lineMode !== null);
  const showCorrected = $derived(app.active && !app.showOriginal && app.lineMode === null && !app.faceMode);
</script>

<svelte:window onkeydown={onKeydown} onresize={positionHelp} />

{#snippet toolHeading(tool: Tool, on?: boolean, toggle?: (on: boolean) => void)}
  <h2 class="tool">
    {#if desktop && helpImages[tool]}<img src={helpImages[tool]} alt="" />{/if}
    <span>{t(`${tool}.title`)}</span>
    <button
      class="help"
      aria-label={t("editor.toolHelp", { tool: t(`${tool}.title`) })}
      aria-haspopup="dialog"
      onclick={(e) => (help = { tool, button: e.currentTarget })}
    >?</button>
    {#if desktop && toggle}
      <input
        class="switch"
        type="checkbox"
        role="switch"
        aria-label={t(`${tool}.title`)}
        checked={on}
        onchange={(e) => toggle(e.currentTarget.checked)}
      />
    {/if}
  </h2>
{/snippet}

{#snippet nav(delta: number)}
  <button
    class={["nav", "icon", delta < 0 ? "previous" : "next"]}
    onclick={() => app.step(delta)}
    disabled={!app.images[app.selected + delta]}
    title={t(delta < 0 ? "editor.previous" : "editor.next")}
    aria-label={t(delta < 0 ? "editor.previous" : "editor.next")}><Icon name={delta < 0 ? "left" : "right"} /></button
  >
{/snippet}

<div class={["editor", { desktop }]}>
  {#if desktop}
    <header class="bar">
      <button onclick={() => app.closeEditor()} title={t("editor.backTitle")}><Icon name="grid" size={18} />{t("editor.back")}</button>
      <span class="spacer"></span>
      {@render nav(-1)}
      <span class="name" title={app.current?.name}><strong>{app.current?.name}</strong></span>
      {#if app.dirty}<span class="changed" title={t("editor.unsaved")}>{t("editor.changed")}</span>{/if}
      {@render nav(1)}
      <span class="spacer"></span>
      <button
        class={{ on: app.showOriginal }}
        aria-pressed={app.showOriginal}
        onclick={() => (app.showOriginal = !app.showOriginal)}
        disabled={!app.active}
        title={t("editor.compareTitle")}><Icon name="compare" size={18} /><span class="label">{t("editor.original")}</span></button
      >
      <button onclick={() => app.resetEdits()} disabled={!app.active || app.saving} title={t("editor.resetTitle")}
        ><Icon name="undo" size={18} /><span class="label">{t("editor.reset")}</span></button
      >
      <button
        class="primary"
        onclick={() => app.save()}
        disabled={!app.active || app.saving}
        title={t("editor.saveTitle", { shortcut: saveShortcut })}>{app.saving ? t("editor.saving") : t("editor.save")}</button
      >
      <button
        class={["icon", { on: layout.shown.filmstrip }]}
        onclick={() => layout.toggle("filmstrip")}
        aria-pressed={layout.shown.filmstrip}
        title={t("layout.filmstrip")}
        aria-label={t("layout.filmstrip")}><Icon name="filmstrip" /></button
      >
      <button
        class={["icon", { on: layout.shown.tools }]}
        onclick={() => layout.toggle("tools")}
        aria-pressed={layout.shown.tools}
        title={t("layout.tools")}
        aria-label={t("layout.tools")}><Icon name="sidebarRight" /></button
      >
    </header>
  {:else}
  <header class="toolbar">
    <Brand />
    <span class="divider"></span>
    <button class="back" onclick={() => app.closeEditor()} title={t("editor.backTitle")} aria-label={t("editor.backTitle")}>
      <Icon name="up" /><span>{t("editor.back")}</span>
    </button>
    <span class="spacer"></span>
    {@render nav(-1)}
    <div class="title">
      <div class="file">
        <span class="name" title={app.current?.name}>{app.current?.name}</span>
        {#if app.dirty}<span class="dirty" title={t("editor.unsaved")}>●</span>{/if}
      </div>
      <div class="pos">{t("editor.position", { index: app.selected + 1, count: app.images.length })}</div>
    </div>
    {@render nav(1)}
    <span class="spacer"></span>
    <button
      class={["compare", { on: app.showOriginal }]}
      onclick={compareClick}
      onpointerdown={compareDown}
      onpointerup={compareUp}
      onpointercancel={compareUp}
      oncontextmenu={(e) => touchScreen && e.preventDefault()}
      disabled={!app.active}
      title={t("editor.compareTitle")}
    >
      {touchScreen ? t("editor.holdForOriginal") : app.showOriginal ? t("editor.showCorrected") : t("editor.showOriginal")}
    </button>
    <button
      class="save primary"
      onclick={() => app.save()}
      disabled={!app.active || app.saving}
      title={t("editor.saveTitle", { shortcut: saveShortcut })}
    >
      {app.saving ? t("editor.saving") : t("editor.save")}
    </button>
  </header>
  {/if}

  <div class="body">
    <div class="center">
    <!-- svelte-ignore a11y_no_static_element_interactions -->
    <div
      class="stage"
      ondblclick={() => { if (!overlayMode) app.openViewer(); }}
      onpointerdown={swipeStart}
      onpointerup={swipeEnd}
      onpointercancel={() => (swipe = null)}
    >
      {#if app.current}
        {#if gpu}
          <!-- After overwriting, `modified` changes: reload the image. -->
          {#key `${app.current.path}|${app.current.modified}`}
            <CorrectionCanvas
              src={imageUrl(app.current, PREVIEW)}
              low={imageUrl(app.current, THUMB)}
              alt={app.current.name}
              mapping={showCorrected ? mapping : null}
              onsize={(width, height) => (size = { width, height })}
              onunsupported={() => (gpu = false)}
            >
              {#snippet overlay()}
                {#if app.faceMode && size}
                  <FaceEditor width={size.width} height={size.height} bind:faces={app.settings.centerBloat.faces} />
                {:else if app.lineMode && size}
                  <GuideLines
                    bind:this={guideLines}
                    width={size.width}
                    height={size.height}
                    bind:lines={app.lines}
                    mode={app.lineMode}
                    onchange={applyLines}
                  />
                {/if}
              {/snippet}
            </CorrectionCanvas>
          {/key}
        {:else if showCorrected && cpuPreview}
          <ProgressiveImage low={cpuPreview} high={cpuPreview} alt={app.current.name} fit="contain" />
        {:else}
          <ProgressiveImage
            low={imageUrl(app.current, PREVIEW)}
            high={imageUrl(app.current, FULL)}
            alt={app.current.name}
            fit="contain"
          />
        {/if}
        {#if app.showOriginal}<span class="badge">{t("editor.original")}</span>{/if}
        {#if !gpu && cpuBusy}<span class="badge busy">{t("editor.computing")}</span>{/if}
        {#if app.saving}
          <span class="badge busy">{t("editor.savingFull")}</span>
        {:else if app.notice}
          <span class="badge busy">{app.notice}</span>
        {/if}
      {/if}
    </div>

      {#if desktop && layout.shown.filmstrip && app.images.length > 1}
        <div class="filmstrip" {@attach centered}>
          {#each strip as image, i (image.path)}
            <button
              class={{ current: stripStart + i === app.selected }}
              aria-current={stripStart + i === app.selected ? "true" : undefined}
              title={image.name}
              aria-label={image.name}
              onclick={(e) => {
                e.currentTarget.blur();
                void app.step(stripStart + i - app.selected);
              }}><img src={imageUrl(image, THUMB)} alt="" draggable="false" /></button
            >
          {/each}
        </div>
      {/if}
    </div>

    {#if !desktop || layout.shown.tools}
    <aside class="panel" bind:this={panel}>
      <section class={["card", { on: app.settings.edgeStretch.mode !== "off" }]}>
      {@render toolHeading("edgeStretch", app.settings.edgeStretch.mode !== "off", features.diagonal ? undefined : toggleEdgeStretch)}
      {#if features.diagonal}
        <div class="modes" role="radiogroup" aria-label={t("edgeStretch.modeGroup")}>
          {#each modes as m (m.value)}
            <button
              role="radio"
              aria-checked={app.settings.edgeStretch.mode === m.value}
              class={{ selected: app.settings.edgeStretch.mode === m.value }}
              title={m.title}
              onclick={() => setMode(m.value)}>{m.label}</button
            >
          {/each}
        </div>
      {:else if !desktop}
        <label class="check" title={t("edgeStretch.mode.hvTitle")}>
          <input
            type="checkbox"
            checked={app.settings.edgeStretch.mode !== "off"}
            onchange={(e) => toggleEdgeStretch(e.currentTarget.checked)}
          />
          {t("edgeStretch.enable")}
        </label>
      {/if}

      {#if app.settings.edgeStretch.mode === "horizontal-vertical"}
        <label class="slider">
          <span>{t("edgeStretch.horizontal")} <output>{app.settings.edgeStretch.horizontal}</output></span>
          <input
            type="range"
            disabled={overlayMode}
            min="0"
            max="200"
            bind:value={app.settings.edgeStretch.horizontal}
            ondblclick={() => resetSlider("horizontal")}
            title={t("edgeStretch.horizontalTitle")}
          />
        </label>
        <label class="slider">
          <span>{t("edgeStretch.vertical")} <output>{app.settings.edgeStretch.vertical}</output></span>
          <input
            type="range"
            disabled={overlayMode}
            min="0"
            max="100"
            bind:value={app.settings.edgeStretch.vertical}
            ondblclick={() => resetSlider("vertical")}
            title={t("edgeStretch.verticalTitle")}
          />
        </label>
      {:else if app.settings.edgeStretch.mode === "diagonal"}
        <label class="slider">
          <span>{t("edgeStretch.intensity")} <output>{app.settings.edgeStretch.diagonal}</output></span>
          <input
            type="range"
            disabled={overlayMode}
            min="0"
            max="200"
            bind:value={app.settings.edgeStretch.diagonal}
            ondblclick={() => resetSlider("diagonal")}
            title={t("edgeStretch.intensityTitle")}
          />
        </label>
      {/if}
      </section>

      {#if features.perspective}
        <section class="card on">
        {@render toolHeading("perspective")}
        {#if gpu}
          <div class="lines">
            <button
              class={{ selected: app.lineMode === "vertical" }}
              aria-pressed={app.lineMode === "vertical"}
              title={t("perspective.verticalLinesTitle")}
              onclick={() => toggleLineMode("vertical")}>{t("perspective.verticalLines")}</button
            >
            <button
              class={{ selected: app.lineMode === "horizontal" }}
              aria-pressed={app.lineMode === "horizontal"}
              title={t("perspective.horizontalLinesTitle")}
              onclick={() => toggleLineMode("horizontal")}>{t("perspective.horizontalLines")}</button
            >
          </div>
          {#if app.lineMode}
            <p class="hint">
              {app.lineMode === "vertical" ? t("perspective.drawVertical") : t("perspective.drawHorizontal")}
            </p>
            <button class="small" onclick={() => (app.lineMode = null)}>{t("perspective.done")}</button>
          {/if}
          {#if app.lines.length > 0}
            <p class="line-status">
              {tn("perspective.lineCount", app.lines.length)}
              <button class="small" onclick={resetLines} title={t("perspective.resetLinesTitle")}>{t("perspective.resetLines")}</button>
            </p>
            {#if !app.linesApplied}
              <p class="line-status warn">
                {t("perspective.notApplied")}
                <button class="small" onclick={applyLines}>{t("perspective.apply")}</button>
              </p>
            {/if}
          {/if}
        {/if}
        {#each perspectiveSliders as slider (slider.key)}
          <label class="slider">
            <span>
              {t(`perspective.${slider.key}`)}
              <output>{app.settings.perspective[slider.key]}{slider.unit ?? ""}</output>
            </span>
            <input
              type="range"
            disabled={overlayMode}
              min={-PERSPECTIVE_RANGES[slider.key]}
              max={PERSPECTIVE_RANGES[slider.key]}
              step={slider.step}
              bind:value={app.settings.perspective[slider.key]}
              oninput={() => perspectiveEdited(slider.key)}
              ondblclick={() => resetPerspectiveSlider(slider.key)}
              title={t(`perspective.${slider.key}Title`)}
            />
          </label>
        {/each}
        </section>
      {/if}

      <section class={["card", { on: app.settings.centerBloat.enabled }]}>
      {@render toolHeading("centerBloat", app.settings.centerBloat.enabled, toggleCenterBloat)}
      {#if !desktop}
        <label class="check">
          <input
            type="checkbox"
            checked={app.settings.centerBloat.enabled}
            onchange={(e) => toggleCenterBloat(e.currentTarget.checked)}
          />
          {t("centerBloat.enable")}
        </label>
      {/if}
      {#if app.settings.centerBloat.enabled}
        {#if detecting}
          <p class="line-status">{t("centerBloat.detecting")}</p>
        {:else if detectError}
          <p class="line-status warn">{t("centerBloat.detectFailed", { error: detectError })}</p>
        {:else if app.settings.centerBloat.faces.length === 0}
          <p class="line-status warn">{t("centerBloat.noFaces")}</p>
        {:else}
          <p class="line-status">{tn("centerBloat.faceCount", app.settings.centerBloat.faces.length)}</p>
        {/if}
        {#if gpu}
          <div class="lines">
            <button class={{ selected: app.faceMode }} aria-pressed={app.faceMode} onclick={toggleFaceMode}
              >{t("centerBloat.editFaces")}</button
            >
            <button onclick={runDetection} disabled={detecting}>{t("centerBloat.detectAgain")}</button>
          </div>
          {#if app.faceMode}
            <p class="hint">{t("centerBloat.editHint")}</p>
            <button class="done primary" onclick={() => (app.faceMode = false)}>{t("perspective.done")}</button>
          {/if}
        {/if}
        <label class="slider">
          <span>{t("centerBloat.strength")} <output>{app.settings.centerBloat.strength}</output></span>
          <input
            type="range"
            disabled={overlayMode}
            min="0"
            max="200"
            bind:value={app.settings.centerBloat.strength}
            ondblclick={() => (app.settings.centerBloat.strength = STRENGTH_DEFAULT)}
            title={t("centerBloat.strengthTitle")}
          />
        </label>
        <label class="slider">
          <span>
            {t("centerBloat.distance")}
            <output>
              {#if app.settings.centerBloat.distanceCm === null}
                {estimatedDistance ? t("centerBloat.autoDistance", { cm: Math.round(estimatedDistance) }) : "–"}
              {:else}
                {app.settings.centerBloat.distanceCm} cm
              {/if}
            </output>
          </span>
          <input
            type="range"
            disabled={overlayMode}
            min={DISTANCE_RANGE.min}
            max={DISTANCE_RANGE.max}
            value={app.settings.centerBloat.distanceCm ??
              Math.min(DISTANCE_RANGE.max, Math.max(DISTANCE_RANGE.min, Math.round(estimatedDistance ?? 40)))}
            oninput={(e) => (app.settings.centerBloat.distanceCm = Number(e.currentTarget.value))}
            ondblclick={() => (app.settings.centerBloat.distanceCm = null)}
            title={t("centerBloat.distanceTitle")}
          />
        </label>
      {/if}

      </section>

      <section class="common">
      <h2>{t("correction.common")}</h2>
      <label class="check">
        <input type="checkbox" bind:checked={app.settings.autoCrop} />
        {t("correction.autoCrop")}
      </label>

      <label class="focal">
        <span>{t("correction.focalLength")}</span>
        <span class="row">
          <input type="number" min="8" max="300" step="1" bind:value={app.settings.focalLength35mm} disabled={overlayMode} /> mm
        </span>
        {#if focalFromExif === false}
          <small class="warn">{t("correction.focalMissing")}</small>
        {:else if focalFromExif}
          <small>{t("correction.focalFromExif")}</small>
        {/if}
      </label>
      {#if !gpu}
        <p class="hint">{t("editor.noWebgl")}</p>
      {/if}
      </section>
    </aside>
    {/if}
    <dialog
      bind:this={helpDialog}
      aria-label={help && t("editor.toolHelp", { tool: t(`${help.tool}.title`) })}
      onclose={() => {
        help?.button.focus({ preventScroll: true });
        help = null;
      }}
      onclick={(e) => {
        const rect = helpDialog.getBoundingClientRect();
        if (e.clientX < rect.left || e.clientX > rect.right || e.clientY < rect.top || e.clientY > rect.bottom)
          helpDialog.close();
      }}
    >
      {#if help}
        {#if helpImages[help.tool]}<img src={helpImages[help.tool]} alt="" />{/if}
        <p>{t(`${help.tool}.hint`)}</p>
        <button onclick={() => helpDialog.close()}>{t("dialog.ok")}</button>
      {/if}
    </dialog>
  </div>
</div>

<style>
  .editor {
    display: flex;
    flex-direction: column;
    height: 100%;
  }
  .divider {
    width: 1px;
    height: 32px;
    background: var(--border);
  }
  .spacer {
    flex: 1;
  }
  .back {
    gap: 12px;
  }
  .nav {
    width: 44px;
    padding: 0;
  }
  .nav:not(:hover) {
    background: transparent;
  }
  .title {
    min-width: 120px;
    line-height: 1.3;
    text-align: center;
  }
  .file {
    display: flex;
    justify-content: center;
    font-size: 16px;
    font-weight: 650;
  }
  .name {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .pos {
    color: var(--muted);
  }
  .dirty {
    color: var(--accent);
    margin-left: 6px;
    font-size: 10px;
    align-self: center;
  }
  /* Narrow windows: only the icon, so the header stays in one row. */
  @media (max-width: 1100px) {
    .toolbar {
      flex-wrap: nowrap;
    }
    .toolbar :global(.brand .name) {
      display: none;
    }
  }
  @media (max-width: 900px) {
    .back span {
      display: none;
    }
  }
  .body {
    flex: 1;
    display: flex;
    min-height: 0;
  }
  .center {
    display: flex;
    flex: 1;
    flex-direction: column;
    min-width: 0;
    min-height: 0;
  }
  .stage {
    flex: 1;
    position: relative;
    margin: 16px;
    min-height: 0;
  }
  .panel {
    box-sizing: border-box;
    width: 320px;
    overflow-y: auto;
    flex: none;
    border-left: 1px solid var(--border);
    background: var(--panel);
    padding: 18px 20px;
  }
  h2 {
    font-size: 15px;
    font-weight: 650;
    border-top: 1px solid var(--border);
    padding-top: 18px;
    margin: 4px 0 14px;
  }
  section:first-child h2 {
    border-top: none;
    padding-top: 0;
  }
  h2.tool {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 6px;
  }
  .help {
    flex: none;
    width: 26px;
    height: 26px;
    border-radius: 50%;
    border-color: currentColor;
    background: transparent;
    color: var(--muted);
    padding: 0;
  }
  .help:hover, .help:focus-visible {
    color: var(--text);
  }
  dialog {
    position: fixed;
    inset: auto;
    margin: 0;
    box-sizing: border-box;
    max-width: none;
    padding: 14px 16px;
    border: 1px solid var(--border);
    border-radius: 8px;
    background: var(--panel);
    color: var(--text);
    box-shadow: 0 6px 20px #0006;
    text-align: right;
  }
  dialog::backdrop {
    background: #0005;
  }
  /* The fixed ratio reserves the height before the picture is loaded, for positionHelp(). */
  dialog img {
    display: block;
    width: 100%;
    max-width: 360px;
    aspect-ratio: 3 / 2;
    margin: 0 auto 12px;
    border-radius: 8px;
  }
  dialog p {
    text-align: left;
    line-height: 1.45;
    margin: 0 0 12px;
  }
  .hint {
    color: var(--muted);
    font-size: 13px;
    line-height: 1.45;
  }
  .compare.on {
    color: var(--accent);
  }
  /* Phones: image on top, the correction panel as a sheet below it. */
  @media (max-width: 700px) {
    /* First row: back, file name, save. Second row: previous, compare, next. */
    .toolbar {
      flex-wrap: wrap;
      row-gap: 4px;
    }
    .toolbar::before {
      content: "";
      flex: 0 0 100%;
      order: 1;
    }
    .toolbar > .spacer,
    .divider,
    .toolbar :global(.brand) {
      display: none;
    }
    .back {
      width: 46px;
      padding: 0;
    }
    .title {
      flex: 1 1 0;
      min-width: 0;
      padding: 0 4px;
      text-align: left;
    }
    .file {
      justify-content: flex-start;
      font-size: 17px;
    }
    .previous,
    .compare,
    .next {
      order: 2;
    }
    .toolbar .nav {
      width: 56px;
      background: #38383b;
    }
    .toolbar .compare {
      flex: 1 1 0;
      min-width: 0;
    }
    .next {
      order: 3;
    }
    .body {
      flex-direction: column;
    }
    .stage {
      margin: 8px;
      min-height: 0;
      touch-action: none;
    }
    .panel {
      width: auto;
      height: 42%;
      border-left: none;
      border-top: 1px solid var(--border);
      border-radius: 16px 16px 0 0;
      padding: 18px 16px calc(12px + env(safe-area-inset-bottom));
    }
    .compare {
      user-select: none;
      -webkit-user-select: none;
      -webkit-touch-callout: none;
    }
  }
  /* Desktop: slim header, filmstrip and tool cards. */
  .bar .name {
    font-size: 14px;
  }
  .bar strong {
    font-weight: 600;
  }
  .changed {
    color: var(--accent);
    font-size: 13px;
  }
  @media (max-width: 1000px) {
    .bar .label {
      display: none;
    }
  }
  .filmstrip {
    position: relative;
    display: flex;
    flex: none;
    gap: 10px;
    padding: 6px 16px 16px;
    overflow-x: auto;
    scrollbar-width: none;
  }
  .filmstrip::-webkit-scrollbar {
    display: none;
  }
  .filmstrip button {
    flex: none;
    padding: 0;
    border: 0;
    border-radius: 6px;
    background: none;
    opacity: 0.65;
  }
  /* Centers a strip that is narrower than the window. */
  .filmstrip button:first-child {
    margin-left: auto;
  }
  .filmstrip button:last-child {
    margin-right: auto;
  }
  .filmstrip button:hover {
    opacity: 1;
  }
  .filmstrip .current {
    opacity: 1;
    box-shadow:
      0 0 0 2px var(--bg),
      0 0 0 4px var(--accent);
  }
  .filmstrip img {
    display: block;
    width: 76px;
    height: 52px;
    border-radius: 6px;
    background: var(--placeholder);
    object-fit: cover;
  }
  .desktop .panel {
    width: 330px;
    padding: 14px;
  }
  .desktop .card {
    box-sizing: border-box;
    margin-bottom: 12px;
    padding: 12px 14px;
    border: 1px solid var(--border);
    border-radius: 14px;
  }
  .desktop .card.on {
    border-color: #45454b;
    background: #28282c;
  }
  .desktop h2 {
    border: 0;
    padding: 0;
    font-size: 14px;
    font-weight: 600;
  }
  .desktop h2.tool {
    gap: 10px;
    margin: 0;
  }
  .desktop h2.tool span {
    flex: 1;
    line-height: 1.3;
  }
  .desktop h2.tool img {
    width: 54px;
    height: 36px;
    border-radius: 7px;
  }
  .desktop .card.on h2.tool {
    margin-bottom: 14px;
  }
  .desktop .card > :last-child {
    margin-bottom: 0;
  }
  .desktop .common {
    padding: 8px 14px;
  }
  .desktop .slider,
  .desktop .check,
  .desktop .focal {
    font-size: 14px;
  }
  .switch {
    flex: none;
    appearance: none;
    width: 40px;
    height: 24px;
    margin: 0;
    border-radius: 12px;
    background: #55555c;
    transition: background 0.15s;
  }
  .switch::before {
    content: "";
    display: block;
    width: 18px;
    height: 18px;
    margin: 3px;
    border-radius: 50%;
    background: #fff;
    transition: transform 0.15s;
  }
  .switch:checked {
    background: var(--accent);
  }
  .switch:checked::before {
    transform: translateX(16px);
  }
  @media (prefers-reduced-motion: reduce) {
    .switch,
    .switch::before {
      transition: none;
    }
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
    gap: 6px;
    margin-bottom: 18px;
  }
  .modes button,
  .lines button {
    min-height: 40px;
    border-color: #4a4a4e;
    border-radius: 10px;
    background: #323235;
    font-size: 15px;
  }
  .modes button {
    padding: 0 14px;
    text-align: left;
  }
  @media (max-width: 700px) {
    .modes button,
    .lines button {
      min-height: 44px;
    }
  }
  .lines {
    display: flex;
    gap: 4px;
    margin-bottom: 8px;
  }
  .lines button {
    flex: 1;
  }
  .modes button.selected,
  .lines button.selected {
    border-color: var(--accent);
    background: #3d2c22;
    color: #ffb185;
  }
  .slider,
  .focal {
    display: flex;
    flex-direction: column;
    gap: 8px;
    margin-bottom: 16px;
    font-size: 15px;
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
    gap: 10px;
    align-items: center;
    margin-bottom: 18px;
    font-size: 15px;
  }
  .check input {
    width: 18px;
    height: 18px;
    margin: 0;
  }
  .slider input {
    height: 24px;
    margin: 0;
  }
  .focal .row {
    display: flex;
    align-items: center;
    gap: 6px;
  }
  .focal input {
    width: 64px;
    font-size: 15px;
  }
  small {
    color: var(--muted);
  }
  .small {
    font-size: 13px;
    padding: 4px 10px;
  }
  .done {
    display: block;
    width: 100%;
    min-height: 40px;
    margin: 4px 0 20px;
    font-size: 15px;
  }
  .slider:has(input:disabled),
  .focal:has(input:disabled) {
    opacity: 0.4;
  }
  .line-status {
    display: flex;
    gap: 8px;
    align-items: center;
    justify-content: space-between;
    font-size: 13px;
    margin: 0 0 10px;
  }
  .line-status.warn {
    color: #ff9f0a;
  }
  small.warn {
    color: #ff9f0a;
  }
</style>
