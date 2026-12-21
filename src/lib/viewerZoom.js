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

/**
 * Keep the image point under the pointer fixed until layout reaches an edge.
 * Pointer coordinates are CSS pixels relative to the viewport center.
 * @param {ReturnType<typeof layout>} frame
 * @param {number} factor @param {number} dx @param {number} dy
 */
export function pinch(frame, factor, dx, dy) {
  // Fit can lie outside the step range. Allow a smooth return from there.
  const min = Math.min(steps[0], frame.scale);
  const max = Math.max(steps[steps.length - 1], frame.scale);
  const scale = Math.max(min, Math.min(max, frame.scale * factor));
  const shift = 1 - frame.scale / scale;
  return {
    scale,
    center: {
      x: frame.x.center + dx * shift / frame.x.size,
      y: frame.y.center + dy * shift / frame.y.size,
    },
  };
}

/** @param {WheelEvent} event @param {number} width @param {number} height */
export function scrollPixels(event, width, height) {
  const { deltaMode, deltaX, deltaY } = event;
  const unit = deltaMode === 1 ? 16 : 1;
  return {
    x: deltaX * (deltaMode === 2 ? width : unit),
    y: deltaY * (deltaMode === 2 ? height : unit),
  };
}
