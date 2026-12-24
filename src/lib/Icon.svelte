<script lang="ts">
  /** Icons for buttons, in the text color: line drawings, and filled triangles for navigation. */
  const paths = {
    folder: "M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z",
    images: "M6 4h12a3 3 0 0 1 3 3v10a3 3 0 0 1-3 3H6a3 3 0 0 1-3-3V7a3 3 0 0 1 3-3zM8.5 8a1.5 1.5 0 1 0 0 3a1.5 1.5 0 1 0 0-3zM4 18l5-5 3 3 4-5 5 6",
    left: "M16.5 5v14l-10-7z",
    right: "M7.5 5v14l10-7z",
    ascending: "M12 19V5M6 11l6-6 6 6",
    descending: "M12 5v14M6 13l6 6 6-6",
    up: "M5 16.5h14l-7-10z",
  };
  const filled = ["left", "right", "up"];
  let { name }: { name: keyof typeof paths } = $props();
</script>

<svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true" class={{ filled: filled.includes(name) }}><path d={paths[name]} /></svg>

<style>
  svg {
    flex: none;
    fill: none;
    stroke: currentColor;
    stroke-width: 2;
    stroke-linecap: round;
    stroke-linejoin: round;
  }
  .filled {
    fill: currentColor;
  }
</style>
