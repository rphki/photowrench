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
    sidebarLeft: "M4 5h16v14H4zM9.5 5v14",
    sidebarRight: "M4 5h16v14H4zM14.5 5v14",
    filmstrip: "M4 5h16v14H4zM4 14.5h16M9.5 14.5V19M14.5 14.5V19",
    chevron: "M9 6l6 6-6 6",
    check: "M5 12.5l4.5 4.5L19 7.5",
    move: "M4 12h15M13 6l6 6-6 6",
    copy: "M8 8h11v11H8zM5 15V5h10",
    trash: "M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13",
    filter: "M4 6h16M7 12h10M10 18h4",
    close: "M6 6l12 12M18 6L6 18",
    grid: "M4 4h6.5v6.5H4zM13.5 4H20v6.5h-6.5zM4 13.5h6.5V20H4zM13.5 13.5H20V20h-6.5z",
    edit: "M4 20l1-4L16 5l3 3L8 19z",
    fullscreen: "M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5",
    undo: "M8 5L4 9l4 4M4 9h10a5 5 0 0 1 0 10h-3",
    compare: "M4 5h16v14H4zM12 3v18",
    info: "M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18zM12 11v5.5M12 7.5v.01",
    order: "M4 4h6v6H4zM4 14h6v6H4zM14 7h6M14 17h6",
  };
  const filled = ["left", "right", "up"];
  let { name, size = 20 }: { name: keyof typeof paths; size?: number } = $props();
</script>

<svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" class={{ filled: filled.includes(name) }}><path d={paths[name]} /></svg>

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
