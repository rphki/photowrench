<script lang="ts">
  import { PREVIEW, THUMB, formatBytes, imageInfo, imageUrl, type ImageEntry, type ImageInfo } from "./api";
  import ProgressiveImage from "./ProgressiveImage.svelte";
  import { formatDateTime, t } from "./i18n";

  let { entry }: { entry: ImageEntry } = $props();

  let info = $state<ImageInfo | null>(null);

  $effect(() => {
    const path = entry.path;
    info = null;
    let cancelled = false;
    imageInfo(path)
      .then((i) => !cancelled && (info = i))
      .catch(() => {});
    return () => (cancelled = true);
  });

  function formatDate(exif?: string): string | undefined {
    // EXIF: "2024-07-14 18:03:12" or "2024:07:14 18:03:12"
    const m = exif?.match(/^(\d{4})[-:](\d{2})[-:](\d{2})[ T](\d{2}):(\d{2})/);
    if (!m) return exif;
    // Local time of the camera, without a time zone.
    return formatDateTime(new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]));
  }

  const rows = $derived.by(() => {
    const r: [string, string | undefined][] = [
      [t("info.file"), entry.name],
      [t("info.size"), formatBytes(entry.size)],
      [t("info.dimensions"), info?.width && info?.height ? `${info.width} × ${info.height}` : undefined],
      [t("info.taken"), formatDate(info?.dateTaken)],
      [t("info.camera"), info?.camera],
      [t("info.lens"), info?.lens],
      [
        t("info.focalLength"),
        info?.focalLength
          ? info.focalLength + (info.focalLength35mm ? ` (${t("info.equiv35", { mm: info.focalLength35mm })})` : "")
          : undefined,
      ],
      [t("info.exposure"), [info?.aperture, info?.exposureTime, info?.iso ? `ISO ${info.iso}` : undefined].filter(Boolean).join(" · ") || undefined],
    ];
    return r.filter((row): row is [string, string] => !!row[1]);
  });
</script>

<div class="preview">
  <ProgressiveImage low={imageUrl(entry, THUMB)} high={imageUrl(entry, PREVIEW)} alt={entry.name} />
  <dl>
    {#each rows as [label, value] (label)}
      <dt>{label}</dt>
      <dd title={value}>{value}</dd>
    {/each}
  </dl>
</div>

<style>
  .preview {
    padding: 12px;
  }
  .preview :global(.progressive) {
    width: 100%;
  }
  dl {
    display: grid;
    grid-template-columns: max-content 1fr;
    gap: 4px 12px;
    margin: 14px 0 0;
    font-size: 12px;
  }
  dt {
    color: var(--muted);
  }
  dd {
    margin: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
</style>
