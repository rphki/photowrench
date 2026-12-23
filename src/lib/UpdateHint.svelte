<script lang="ts">
  /** Bar that offers to reload when a new version is ready (web app only). */
  import { onMount } from "svelte";
  import { platform } from "./api";
  import { t } from "./i18n";
  import { app } from "./state.svelte";

  let reload = $state.raw<(() => void) | null>(null);

  onMount(() => platform.onUpdateReady?.((r) => (reload = r)));

  async function update() {
    if (await app.confirmDiscard()) reload?.();
  }
</script>

<div role="status">
  {#if reload}
    <div class="hint">
      <span>{t("update.available")}</span>
      <button class="primary" onclick={update} disabled={app.saving}>{t("update.reload")}</button>
      <button aria-label={t("update.dismiss")} title={t("update.dismiss")} onclick={() => (reload = null)}>×</button>
    </div>
  {/if}
</div>

<style>
  .hint {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 8px;
    padding: 8px calc(12px + env(safe-area-inset-right)) calc(8px + env(safe-area-inset-bottom))
      calc(12px + env(safe-area-inset-left));
    background: var(--panel);
    border-top: 1px solid var(--accent);
  }
  .primary {
    border-color: var(--accent);
  }
</style>
