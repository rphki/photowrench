<script lang="ts">
  /** Start page of the desktop app: recent folders and what the app can do. */
  import { asset } from "$app/paths";
  import { platform } from "./api";
  import { folderName } from "./paths";
  import { forgetFolder, recentFolders } from "./recent";
  import { app } from "./state.svelte";
  import Icon from "./Icon.svelte";
  import centerBloatImage from "./assets/center-bloat.svg";
  import edgeStretchImage from "./assets/edge-stretch.svg";
  import { t, tn } from "./i18n";

  let recent = $state.raw(recentFolders().slice(0, 4));

  async function open(path: string) {
    if (path === app.folder && !app.error) {
      app.home = false;
      return;
    }
    await app.load(() => platform.reopen(path));
    if (!app.error) return;
    const error = app.error;
    app.error = null;
    forgetFolder(path);
    recent = recentFolders().slice(0, 4);
    await platform.message(error, { kind: "error", title: t("browser.openFolder") });
  }
</script>

{#snippet tool(image: string, title: string, text: string)}
  <div class="tool">
    <img src={image} alt="" />
    <div>
      <h3>{title}</h3>
      <p>{text}</p>
    </div>
  </div>
{/snippet}

<div class="scroll">
  <main>
    <div class="top">
      <img src={asset("pwa/icon-192.png")} alt="" draggable="false" />
      <div>
        <h1><span>Photo</span>Wrench</h1>
        <p>{t("start.claim")}</p>
      </div>
      <button class="primary" onclick={() => app.chooseFolder()}><Icon name="folder" />{t("browser.openFolder")}</button>
    </div>
    {#if app.error}<p class="error">{app.error}</p>{/if}
    {#if recent.length}
      <section>
        <h2>{t("start.recent")}</h2>
        <div class="recent">
          {#each recent as folder (folder.path)}
            <button onclick={() => open(folder.path)} title={folder.path}>
              {#if folder.picture}<img src={folder.picture} alt="" />{:else}<span class="none"><Icon name="folder" size={40} /></span>{/if}
              <strong>{folderName(folder.path)}</strong>
              <small>{tn("browser.imageCount", folder.count)}</small>
            </button>
          {/each}
        </div>
      </section>
    {/if}
    <section class="tools">
      {@render tool(edgeStretchImage, t("edgeStretch.title"), t("start.edgeStretch"))}
      {@render tool(centerBloatImage, t("centerBloat.title"), t("start.centerBloat"))}
    </section>
  </main>
</div>

<style>
  .scroll {
    height: 100%;
    overflow-y: auto;
  }
  main {
    display: flex;
    flex-direction: column;
    justify-content: center;
    gap: 44px;
    box-sizing: border-box;
    min-height: 100%;
    max-width: 1080px;
    margin: 0 auto;
    padding: 40px 32px;
    font-size: 14px;
  }
  p,
  h1,
  h2,
  h3 {
    margin: 0;
  }
  p,
  small {
    color: var(--muted);
    line-height: 1.45;
  }
  .top {
    display: flex;
    align-items: center;
    gap: 22px;
  }
  .top img {
    width: 72px;
    height: 72px;
  }
  .top div {
    flex: 1;
  }
  h1 {
    font-size: 40px;
    line-height: 1.1;
    letter-spacing: -0.025em;
  }
  h1 span {
    color: var(--accent);
  }
  .top p {
    margin-top: 6px;
    font-size: 16px;
  }
  .top button {
    display: flex;
    align-items: center;
    gap: 8px;
    height: 48px;
    padding: 0 22px;
    border-radius: 12px;
    font-size: 16px;
  }
  .error {
    color: var(--danger);
  }
  h2 {
    margin-bottom: 14px;
    font-size: 15px;
    font-weight: 600;
  }
  .recent {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: 18px;
  }
  .recent button {
    display: flex;
    flex-direction: column;
    align-items: stretch;
    padding: 0;
    background: none;
    text-align: left;
  }
  .recent img,
  .none {
    box-sizing: border-box;
    width: 100%;
    aspect-ratio: 15 / 8;
    border-radius: 12px;
    object-fit: cover;
  }
  .none {
    display: flex;
    align-items: center;
    justify-content: center;
    background: #242427;
    color: var(--muted);
  }
  .recent button:hover img {
    filter: brightness(1.12);
  }
  .recent strong {
    overflow: hidden;
    margin: 10px 0 1px;
    font-weight: 600;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  small {
    font-size: 13px;
  }
  .tools {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 36px;
    padding-top: 36px;
    border-top: 1px solid var(--border);
  }
  .tool {
    display: flex;
    align-items: center;
    gap: 20px;
  }
  .tool img {
    flex: none;
    width: min(210px, 42%);
    border-radius: 14px;
  }
  h3 {
    margin-bottom: 6px;
    font-size: 16px;
    font-weight: 600;
  }
</style>
