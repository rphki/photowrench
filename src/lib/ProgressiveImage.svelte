<script lang="ts">
  /**
   * Zeigt sofort das kleine Bild (meist schon im Cache) und blendet das große ein,
   * sobald es geladen ist.
   * fit="width": volle Breite, Höhe folgt dem Seitenverhältnis.
   * fit="contain": füllt den Elternbereich und passt das Bild ein.
   */
  let {
    low,
    high,
    alt,
    fit = "width",
  }: { low: string; high: string; alt: string; fit?: "width" | "contain" } = $props();

  let loaded = $state(false);
  let failed = $state(false);

  $effect(() => {
    high;
    loaded = false;
    failed = false;
  });
</script>

<div class="progressive {fit}">
  {#if failed}
    <div class="failed">Bild kann nicht angezeigt werden.</div>
  {:else}
    {#key low}
      <img class="low" src={low} {alt} draggable="false" onerror={() => (failed = true)} />
    {/key}
    {#key high}
      <img
        class={["high", { loaded }]}
        src={high}
        alt=""
        draggable="false"
        onload={() => (loaded = true)}
        onerror={() => (failed = true)}
      />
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
