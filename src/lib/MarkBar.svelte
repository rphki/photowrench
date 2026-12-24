<script lang="ts">
  /** Actions for the marked images, floating over the overview (desktop). */
  import type { TransferMode } from "./platform/types";
  import { app } from "./state.svelte";
  import Icon from "./Icon.svelte";
  import TransferDialog from "./TransferDialog.svelte";
  import { formatNumber, t, tn } from "./i18n";

  let mode = $state<TransferMode | null>(null);
</script>

<div class="marks" role="toolbar" aria-label={t("mark.actions")}>
  <span class="count" role="status" aria-label={tn("mark.count", app.marked.size)}>
    <b>{formatNumber(app.marked.size)}</b><span class="label">{t("mark.marked")}</span>
  </span>
  <button onclick={() => (mode = "move")}><Icon name="move" size={18} />{t("mark.move")}</button>
  <button onclick={() => (mode = "copy")}><Icon name="copy" size={18} />{t("mark.copy")}</button>
  <button onclick={() => app.arrange("marked")}><Icon name="order" size={18} />{t("arrange.open")}</button>
  <button
    class={["icon", { on: app.onlyMarked }]}
    aria-pressed={app.onlyMarked}
    title={t("mark.only")}
    aria-label={t("mark.only")}
    onclick={() => app.setOnlyMarked(!app.onlyMarked)}><Icon name="filter" /></button
  >
  <button class="icon" title={t("mark.trash")} aria-label={t("mark.trash")} onclick={() => app.trashMarked()}
    ><Icon name="trash" /></button
  >
  <button class="icon" title={t("mark.clear")} aria-label={t("mark.clear")} onclick={() => app.clearMarks()}
    ><Icon name="close" /></button
  >
</div>
{#if mode}<TransferDialog {mode} onclose={() => (mode = null)} />{/if}

<style>
  .marks {
    position: absolute;
    bottom: 18px;
    left: 50%;
    z-index: 2;
    display: flex;
    align-items: center;
    gap: 2px;
    max-width: calc(100% - 24px);
    box-sizing: border-box;
    padding: 7px;
    border: 1px solid #45454b;
    border-radius: 15px;
    background: #2a2a2e;
    box-shadow: 0 12px 36px #0008;
    white-space: nowrap;
    transform: translateX(-50%);
  }
  .count {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 0 10px 0 4px;
    font-weight: 600;
  }
  b {
    min-width: 12px;
    padding: 3px 7px;
    border-radius: 12px;
    background: var(--accent);
    color: var(--on-accent);
    text-align: center;
  }
  button {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 8px;
    height: 36px;
    padding: 0 12px;
    border-radius: 9px;
    background: none;
  }
  .icon {
    flex: none;
    width: 36px;
    padding: 0;
  }
  .on {
    color: var(--accent);
    background: var(--selection);
  }
  /* The space between two sidebars can get narrow. */
  @container (max-width: 640px) {
    .label {
      display: none;
    }
    .marks button:not(.icon) :global(svg) {
      display: none;
    }
    .marks button:not(.icon) {
      padding: 0 8px;
    }
  }
  @container (max-width: 480px) {
    .marks {
      flex-wrap: wrap;
      justify-content: center;
      width: max-content;
    }
  }
</style>
