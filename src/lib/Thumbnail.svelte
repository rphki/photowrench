<script lang="ts">
  /** Thumbnail in the image grid; a short text replaces an image that cannot be shown. */
  import { t } from "./i18n";

  let { src, alt }: { src: string; alt: string } = $props();

  /** The URL that failed to load; a new URL gets a new chance. */
  let failedSrc = $state("");
</script>

<!-- An empty URL means the thumbnail is still being made (web app): keep the space empty. -->
{#if src && src === failedSrc}
  <span>{t("image.cannotDisplay")}</span>
{:else if src}
  <img {src} {alt} loading="lazy" decoding="async" draggable="false" onerror={() => (failedSrc = src)} />
{/if}

<style>
  img {
    max-width: 100%;
    max-height: 100%;
    object-fit: contain;
    box-shadow: 0 1px 4px rgba(0, 0, 0, 0.5);
    background: var(--placeholder);
  }
  span {
    padding: 4px;
    color: var(--muted);
    font-size: 11px;
    text-align: center;
  }
</style>
