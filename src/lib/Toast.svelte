<script lang="ts">
  /** Short feedback, and the offer to undo the last change to several images (desktop). */
  import { app } from "./state.svelte";
  import Icon from "./Icon.svelte";
  import { t } from "./i18n";
</script>

<div class={["toasts", { raised: app.marked.size > 0 }]} role="status">
  {#if app.notice}<p>{app.notice}</p>{/if}
  {#if app.undoOffer}
    <p>
      {app.undoOffer.text}
      <button onclick={() => app.undo()}>{t("change.undo")}</button>
      <button class="close" onclick={() => (app.undoOffer = null)} title={t("notice.dismiss")} aria-label={t("notice.dismiss")}
        ><Icon name="close" size={16} /></button
      >
    </p>
  {/if}
</div>

<style>
  .toasts {
    position: absolute;
    bottom: 18px;
    left: 50%;
    z-index: 3;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 8px;
    max-width: calc(100% - 24px);
    transform: translateX(-50%);
    pointer-events: none;
  }
  .toasts.raised {
    bottom: 84px;
  }
  p {
    display: flex;
    align-items: center;
    gap: 10px;
    margin: 0;
    padding: 8px 14px;
    border: 1px solid #45454b;
    border-radius: 12px;
    background: #2a2a2e;
    box-shadow: 0 8px 24px #0007;
    pointer-events: auto;
  }
  button {
    flex: none;
    height: 28px;
    background: none;
    color: var(--accent);
    font-weight: 600;
  }
  .close {
    display: flex;
    align-items: center;
    margin-right: -6px;
    padding: 0 6px;
    color: var(--muted);
  }
</style>
