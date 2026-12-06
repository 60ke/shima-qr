const MAX_SYMBOLS = 32;
let readerPrepared = false;

async function decode(source) {
  const image = new Image();
  image.src = source;
  await image.decode();
  return scanFrame(image);
}

export async function scanFrame(image) {
  const reader = globalThis.ZXingWASM;
  if (!readerPrepared) {
    reader.prepareZXingModule({
      overrides: { locateFile: (path) => chrome.runtime.getURL('vendor/' + path) }
    });
    readerPrepared = true;
  }

  const width = image.videoWidth || image.naturalWidth || image.width;
  const height = image.videoHeight || image.naturalHeight || image.height;
  const scale = Math.min(1, 4096 / Math.max(width, height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width * scale));
  canvas.height = Math.max(1, Math.round(height * scale));
  const context = canvas.getContext('2d', { alpha: false });
  context.fillStyle = 'white';
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(image, 0, 0, canvas.width, canvas.height);

  const pixels = context.getImageData(0, 0, canvas.width, canvas.height);
  const decoded = await reader.readBarcodes(pixels, {
    formats: ['QRCode'],
    tryHarder: true,
    tryRotate: true,
    tryInvert: true,
    maxNumberOfSymbols: MAX_SYMBOLS
  });
  return decoded.filter((item) => item.isValid && item.text).map((item) => item.text);
}

export async function scanPage(windowId) {
  const screenshot = await chrome.tabs.captureVisibleTab(windowId, { format: 'png' });
  return decode(screenshot);
}

export async function scanFile(file) {
  const source = URL.createObjectURL(file);
  try {
    return await decode(source);
  } finally {
    URL.revokeObjectURL(source);
  }
}

