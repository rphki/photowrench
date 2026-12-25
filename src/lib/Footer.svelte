<script lang="ts">
  /** Copyright line that opens the About dialog (web app only). */
  import Icon from "./Icon.svelte";
  import { t } from "./i18n";
  import { app } from "./state.svelte";
</script>

<!-- The whole line is the button: the icon alone is too small to tap. -->
<footer class={{ editing: app.view === "edit" }}>
  <button onclick={() => (app.about = true)} title={t("menu.about", { app: "PhotoWrench" })}>
    <span lang="en">Copyright 2026 Raphael Kirchner</span><Icon name="info" size={15} />
  </button>
</footer>

<style>
  footer {
    flex: none;
    padding-bottom: env(safe-area-inset-bottom);
    border-top: 1px solid var(--border);
    background: var(--panel);
  }
  /* The update hint below then keeps the distance to the screen edge. */
  footer:has(~ :global([role="status"] .hint)) {
    padding-bottom: 0;
  }
  button,
  button:hover:not(:disabled) {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 6px;
    width: 100%;
    height: 30px;
    padding: 0 12px;
    border: 0;
    border-radius: 0;
    background: none;
    color: var(--muted);
    font-size: 12px;
    white-space: nowrap;
  }
  button:hover:not(:disabled) {
    color: var(--text);
  }
  button:focus-visible {
    outline-offset: -2px;
  }
  @media (max-width: 700px) {
    button,
    button:hover:not(:disabled) {
      height: 32px;
    }
  }
  /* Phones, upright or sideways: the image needs the space. */
  @media (max-width: 700px), (max-height: 500px) {
    .editing {
      display: none;
    }
  }
</style>
