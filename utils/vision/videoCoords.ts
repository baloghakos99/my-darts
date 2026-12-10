/**
 * Map a client (CSS pixel) point on an object-contain media element
 * to intrinsic video/canvas coordinates.
 */
export function clientToContainedPoint(
  clientX: number,
  clientY: number,
  elRect: DOMRect,
  mediaWidth: number,
  mediaHeight: number
): { x: number; y: number } | null {
  if (mediaWidth <= 0 || mediaHeight <= 0 || elRect.width <= 0 || elRect.height <= 0) {
    return null;
  }

  const elAspect = elRect.width / elRect.height;
  const mediaAspect = mediaWidth / mediaHeight;

  let contentW: number;
  let contentH: number;
  let offsetX: number;
  let offsetY: number;

  if (elAspect > mediaAspect) {
    contentH = elRect.height;
    contentW = contentH * mediaAspect;
    offsetX = (elRect.width - contentW) / 2;
    offsetY = 0;
  } else {
    contentW = elRect.width;
    contentH = contentW / mediaAspect;
    offsetX = 0;
    offsetY = (elRect.height - contentH) / 2;
  }

  const lx = clientX - elRect.left - offsetX;
  const ly = clientY - elRect.top - offsetY;
  if (lx < 0 || ly < 0 || lx > contentW || ly > contentH) return null;

  return {
    x: (lx / contentW) * mediaWidth,
    y: (ly / contentH) * mediaHeight,
  };
}
