<script lang="ts">
  /** Content of the About window (desktop app, route `/about`). */
  import { asset } from "$app/paths";
  import { platform } from "./api";
  import { t } from "./i18n";
  import Licenses from "./Licenses.svelte";

  const REPOSITORY = "https://github.com/rphki/photowrench";
  let licenses = $state(false);
  const info = platform.about?.info();

  function onkeydown(e: KeyboardEvent) {
    if (e.key !== "Escape") return;
    if (licenses) licenses = false;
    else platform.about?.close();
  }
</script>

<svelte:window {onkeydown} />

<!-- Links open in the browser. A new one has to be allowed in src-tauri/capabilities/about.json. -->
{#snippet link(url: string, text: string)}
  <a href={url} target="_blank" rel="noopener">{text}</a>
{/snippet}

{#if licenses}
  <div class="licenses"><Licenses onback={() => (licenses = false)} /></div>
{:else}
  <main>
    <img src={asset("pwa/icon-192.png")} alt="" draggable="false" />
    {#await info then app}
      {#if app}
        <h1>{app.name}</h1>
        <p class="version">{t("about.version", { version: app.version })}</p>
      {/if}
    {/await}
    <!-- The same in every language. -->
    <p lang="en">Copyright 2026 Raphael Kirchner<br />Code: Apache-2.0, icon: all rights reserved</p>
    <p class="actions">
      {@render link(REPOSITORY, "GitHub")}
      <button onclick={() => (licenses = true)}>{t("licenses.title")}</button>
    </p>
    <div class="author">
      <p>{t("about.workshops")} {@render link("https://rphki.com", "rphki.com")}</p>
      <p>{t("about.consulting")} {@render link("https://customwebcode.com", "customwebcode.com")}</p>
    </div>
  </main>
{/if}

<style>
  .licenses {
    height: 100%;
  }
  main {
    box-sizing: border-box;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 14px;
    min-height: 100%;
    padding: 24px 32px;
    font-size: 14px;
    line-height: 1.5;
    text-align: center;
  }
  img {
    width: 96px;
    height: 96px;
  }
  h1,
  p {
    margin: 0;
  }
  h1 {
    font-size: 24px;
    line-height: 1.2;
  }
  .version {
    margin-top: -10px;
    color: var(--muted);
  }
  .actions {
    display: flex;
    align-items: center;
    gap: 18px;
  }
  .actions button {
    padding: 6px 14px;
  }
  .author {
    display: grid;
    gap: 8px;
    padding-top: 16px;
    border-top: 1px solid var(--border);
  }
  a {
    color: var(--accent);
    text-underline-offset: 2px;
  }
  :global(:focus-visible) {
    outline: 2px solid var(--accent);
    outline-offset: 2px;
  }
</style>
