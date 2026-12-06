globalThis.shimaImagePixels = function (image, geometryOnly = false) {
  if (!image?.naturalWidth) return null;
  if (!geometryOnly) {
    const canvas = document.createElement('canvas');
    const scale = Math.min(1, 2048 / Math.max(image.naturalWidth, image.naturalHeight));
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
    const ctx = canvas.getContext('2d');
    ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
    try {
      return { source: canvas.toDataURL('image/png') };
    } catch (error) {
      if (error.name !== 'SecurityError') throw error;
    }
  }

  // Cross-origin pixels cannot be read from a page canvas. Use only the
  // visible image rectangle, in top-level viewport coordinates.
  let frame = window;
  let { left, top, right, bottom } = image.getBoundingClientRect();
  while (true) {
    left = Math.max(0, left); top = Math.max(0, top);
    right = Math.min(frame.innerWidth, right); bottom = Math.min(frame.innerHeight, bottom);
    if (right <= left || bottom <= top) return null;
    if (frame === frame.top) break;
    const host = frame.frameElement;
    if (!host) return null;
    const bounds = host.getBoundingClientRect();
    const sx = bounds.width / host.offsetWidth, sy = bounds.height / host.offsetHeight;
    left = bounds.left + (host.clientLeft + left) * sx;
    right = bounds.left + (host.clientLeft + right) * sx;
    top = bounds.top + (host.clientTop + top) * sy;
    bottom = bounds.top + (host.clientTop + bottom) * sy;
    frame = frame.parent;
  }
  return { crop: [left, top, right, bottom, frame.innerWidth, frame.innerHeight] };
};
