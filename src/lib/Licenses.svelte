<script lang="ts">
  /** List of the third-party licenses that `scripts/licenses.mjs` adds to every build. */
  import { resolve } from "$app/paths";
  import { t } from "./i18n";

  interface Package {
    name: string;
    version: string;
    license: string;
    copyright: string;
    url: string;
    /** Index into `texts`. */
    text: number;
  }

  let { onback }: { onback: () => void } = $props();

  async function load(): Promise<{ packages: Package[]; texts: string[] }> {
    const response = await fetch(`${resolve("/")}third-party-licenses.json`);
    return response.json();
  }
  const list = load();
  /** Texts are only added to the page when they are opened. */
  let opened = $state<Record<number, boolean>>({});
</script>

<section>
  <header>
    <button onclick={onback}>{t("licenses.back")}</button>
    <h2>{t("licenses.title")}</h2>
  </header>
  <div class="list">
    {#await list then { packages, texts }}
      {#each packages as p, i (i)}
        <details ontoggle={(e) => (opened[i] = e.currentTarget.open)}>
          <summary><strong>{p.name}</strong> {p.version} <span>{p.license}</span></summary>
          {#if opened[i]}
            <p>{p.copyright}</p>
            <p class="url">{p.url}</p>
            <pre>{texts[p.text]}</pre>
          {/if}
        </details>
      {/each}
    {:catch}
      <p>{t("licenses.missing")}</p>
    {/await}
  </div>
</section>

<style>
  section {
    display: flex;
    flex-direction: column;
    height: 100%;
    font-size: 13px;
    text-align: left;
  }
  header {
    display: flex;
    flex: none;
    align-items: center;
    gap: 14px;
    padding: 12px 16px;
    border-bottom: 1px solid var(--border);
    background: var(--panel);
  }
  h2 {
    margin: 0;
    font-size: 15px;
  }
  /* The About dialog has no focus rings. */
  button:focus-visible {
    background: #48484c;
  }
  summary:focus-visible {
    text-decoration: underline;
  }
  .list {
    flex: 1;
    min-height: 0;
    padding: 8px 16px;
    overflow-y: auto;
  }
  summary {
    padding: 5px 0;
    overflow-wrap: anywhere;
  }
  summary span {
    color: var(--muted);
  }
  p {
    margin: 4px 0 8px;
    white-space: pre-line;
    overflow-wrap: anywhere;
  }
  .url,
  pre {
    user-select: text;
    -webkit-user-select: text;
  }
  .url {
    color: var(--muted);
  }
  pre {
    margin: 0 0 12px;
    padding: 12px;
    border-radius: 8px;
    background: var(--placeholder);
    font-size: 11px;
    line-height: 1.45;
    white-space: pre-wrap;
    overflow-wrap: anywhere;
  }
</style>
