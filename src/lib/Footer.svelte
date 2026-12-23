<script lang="ts">
  /** Copyright line with a link to the author (web app only). The same in every language. */
  import { app } from "./state.svelte";

  const year = new Date().getFullYear();
</script>

<footer class={{ editing: app.view === "edit" }}>
  Copyright © {year} <a href="https://rphki.com" target="_blank" rel="noopener">Raphael Kirchner</a>
</footer>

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
  footer:has(+ :global([role="status"] .hint)) {
    padding-bottom: 0;
  }
  a {
    display: inline-block;
    color: var(--text);
    text-underline-offset: 2px;
  }
  a:hover {
    color: var(--accent);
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
