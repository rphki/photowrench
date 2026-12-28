<script lang="ts">
  /** App icon and name at the left of the header (web app). Opens the About dialog. */
  import { asset } from "$app/paths";
  import { t } from "./i18n";
  import { app } from "./state.svelte";

  const about = $derived(t("menu.about", { app: "PhotoWrench" }));
</script>

<h1 class="brand">
  <button onclick={() => (app.about = true)} title={about} aria-label={about}>
    <img src={asset("pwa/header-icon.png")} alt="" draggable="false" />
    <span class="name"><span>Photo</span>Wrench</span>
  </button>
</h1>

<style>
  .brand {
    display: flex;
    flex: none;
    margin: 0;
  }
  .brand button,
  .brand button:hover:not(:disabled) {
    display: flex;
    align-items: center;
    justify-content: flex-start;
    gap: 10px;
    height: 44px;
    padding: 0;
    border: 0;
    background: none;
  }
  img {
    width: 44px;
    height: 44px;
  }
  .name {
    font-size: 24px;
    font-weight: 700;
    line-height: 1;
    letter-spacing: -0.02em;
  }
  .name span {
    color: var(--accent);
  }
  @media (max-width: 700px) {
    .name {
      font-size: 22px;
    }
  }
  @media (max-width: 380px) {
    .name {
      font-size: 19px;
    }
  }
</style>
