import { scanFrame } from './scanner.js';

async function decodeImage({source, crop}) {
  const image = new Image();
  // An offscreen document has no rendering loop to settle HTMLImageElement.decode().
  await new Promise((resolve, reject) => {
    image.onload = resolve;
    image.onerror = () => reject(new Error('无法读取所选图片。'));
    image.src = source;
  });
  if (!crop) return scanFrame(image);

  const [left, top, right, bottom, viewportWidth, viewportHeight] = crop;
  const sx = image.naturalWidth / viewportWidth, sy = image.naturalHeight / viewportHeight;
  const width = (right - left) * sx, height = (bottom - top) * sy;
  const scale = Math.min(1, 4096 / Math.max(width, height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width * scale));
  canvas.height = Math.max(1, Math.round(height * scale));
  canvas.getContext('2d').drawImage(image, left*sx, top*sy, width, height, 0, 0, canvas.width, canvas.height);
  return scanFrame(canvas);
}

function copyText(text) {
  // Offscreen documents cannot receive focus for navigator.clipboard.writeText.
  const field = document.createElement('textarea');
  field.value = text;
  document.body.append(field);
  try {
    field.select();
    if (!document.execCommand('copy')) throw new Error('复制失败，请重新扫描。');
  } finally {
    field.remove();
  }
}

chrome.runtime.onMessage.addListener((message, sender, reply) => {
  if (message.to !== 'image-decoder' || sender.id !== chrome.runtime.id || sender.tab) return;
  (async () => {
    if (message.op === 'copy') copyText(message.text);
    else if (message.op === 'decode') return [...new Set(await decodeImage(message))];
    else throw new Error('无效操作');
  })().then(values => reply({ok:true, values}), error => reply({ok:false, message:error.message}));
  return true;
});
