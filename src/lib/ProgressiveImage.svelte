<script lang="ts">
  /**
   * Shows the small image right away (usually cached already) and fades in the large one
   * once it has loaded.
   * fit="width": full width, height follows the aspect ratio.
   * fit="contain": fills the parent and fits the image inside.
   */
  import { t } from "./i18n";

  let {
    low,
    high,
    alt,
    fit = "width",
  }: { low: string; high: string; alt: string; fit?: "width" | "contain" } = $props();

  let loaded = $state(false);
  let lowFailed = $state(false);
  let highFailed = $state(false);
  // Only show an error when both sizes fail to load; otherwise the small image stays.
  const failed = $derived(lowFailed && highFailed);

  $effect(() => {
    high;
    loaded = false;
    highFailed = false;
  });
  $effect(() => {
    low;
    lowFailed = false;
  });
</script>

<div class="progressive {fit}">
  {#if failed}
    <div class="failed">{t("image.cannotDisplay")}</div>
  {:else}
    <!-- An empty URL means the image is still being prepared (web app): show nothing yet. -->
    {#key low}
      {#if low && !lowFailed}<img class="low" src={low} {alt} draggable="false" onerror={() => (lowFailed = true)} />{/if}
    {/key}
    {#key high}
      {#if high}<img
        class={["high", { loaded }]}
        src={high}
        alt=""
        draggable="false"
        onload={() => (loaded = true)}
        onerror={() => (highFailed = true)}
      />{/if}
    {/key}
  {/if}
</div>

<style>
  .progressive {
    position: relative;
  }
  .progressive.contain {
    position: absolute;
    inset: 0;
  }
  img {
    display: block;
    user-select: none;
  }
  .width .low {
    width: 100%;
    height: auto;
  }
  .contain img {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    object-fit: contain;
  }
  .high {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    object-fit: contain;
    opacity: 0;
  }
  .high.loaded {
    opacity: 1;
  }
  .failed {
    color: var(--muted);
    text-align: center;
    padding: 40px 12px;
  }
</style>
