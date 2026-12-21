/** Scales are image pixels to physical display pixels. */
const steps = [0.05, 0.1, 0.125, 1 / 6, 0.25, 1 / 3, 0.5, 2 / 3, 1, 1.5, 2, 3, 4, 6, 8];

/** @param {number} scale @param {boolean} increase */
export function nextScale(scale, increase) {
  const values = increase ? steps : [...steps].reverse();
  return values.find((value) => increase ? value > scale : value < scale) ?? scale;
}

/**
 * Store the center as a fraction of the full photo, independent of resolution.
 * Snap positions to physical pixels to avoid interpolation at actual size.
 * @param {number} pixels @param {number} viewport @param {number} scale
 * @param {number} center @param {number} dpr
 */
function axis(pixels, viewport, scale, center, dpr) {
  const size = pixels * scale / dpr;
  const min = Math.min(0.5, viewport / (2 * size));
  const visible = Math.max(min, Math.min(1 - min, center));
  const offset = Math.round((viewport / 2 - visible * size) * dpr) / dpr;
  return { size, offset, center: visible, movable: size > viewport + 0.001 };
}

/**
 * @param {{width:number, height:number}} photo
 * @param {{width:number, height:number, dpr:number}} viewport
 * @param {number | null} zoom null follows the viewport on every image.
 * @param {{x:number, y:number}} center
 */
export function layout(photo, viewport, zoom, center) {
  const { width, height, dpr } = viewport;
  const scale = zoom ?? Math.min(width / photo.width, height / photo.height) * dpr;
  const x = axis(photo.width, width, scale, center.x, dpr);
  const y = axis(photo.height, height, scale, center.y, dpr);
  return { x, y, scale };
}
