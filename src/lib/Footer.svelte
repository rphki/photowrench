<script lang="ts">
  /** Copyright line with a link to the author, and the third-party licenses (web app only). */
  import Licenses from "./Licenses.svelte";
  import { t } from "./i18n";
  import { app } from "./state.svelte";

  const year = new Date().getFullYear();
  let dialog: HTMLDialogElement;
  let open = $state(false);

  function show() {
    open = true;
    dialog.showModal();
  }
</script>

<footer class={{ editing: app.view === "edit" }}>
  Copyright © {year} <a href="https://rphki.com" target="_blank" rel="noopener">Raphael Kirchner</a>
  · <button onclick={show}>{t("licenses.title")}</button>
</footer>
<dialog bind:this={dialog} onclose={() => (open = false)}>
  {#if open}<Licenses onback={() => dialog.close()} />{/if}
</dialog>

<style>
  footer {
    flex: none;
    padding: 0 calc(12px + env(safe-area-inset-right)) env(safe-area-inset-bottom)
      calc(12px + env(safe-area-inset-left));
    border-top: 1px solid var(--border);
    background: var(--panel);
    color: var(--muted);
    font-size: 12px;
    line-height: 30px;
    text-align: center;
  }
  /* The update hint below then keeps the distance to the screen edge. */
  footer:has(~ :global([role="status"] .hint)) {
    padding-bottom: 0;
  }
  a {
    display: inline-block;
    color: var(--text);
    text-underline-offset: 2px;
  }
  a:hover,
  button:hover:not(:disabled) {
    color: var(--accent);
  }
  button,
  button:hover:not(:disabled) {
    padding: 0;
    border: 0;
    background: none;
    line-height: inherit;
    text-decoration: underline;
    text-underline-offset: 2px;
  }
  dialog {
    box-sizing: border-box;
    width: min(720px, calc(100vw - 24px));
    max-width: none;
    height: min(720px, calc(100dvh - 24px));
    max-height: none;
    padding: 0;
    border: 1px solid var(--border);
    border-radius: 10px;
    background: var(--panel);
    color: var(--text);
    overflow: hidden;
  }
  dialog::backdrop {
    background: rgba(0, 0, 0, 0.5);
  }
  @media (max-width: 700px) {
    footer {
      font-size: 13px;
      line-height: 36px;
    }
  }
  /* Phones, upright or sideways: the image needs the space. */
  @media (max-width: 700px), (max-height: 500px) {
    .editing {
      display: none;
    }
  }
</style>
