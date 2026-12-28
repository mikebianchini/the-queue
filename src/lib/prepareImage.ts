/**
 * Images are stored inline as data URLs in D1, which rejects any string or row
 * over 2,000,000 bytes. Phone photos are routinely larger than that, so shrink them
 * in the browser. The cap leaves room for a row that holds several images.
 */
const MAX_DATA_URL_LENGTH = 600_000;
const PASSTHROUGH_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif']);
const ATTEMPTS: ReadonlyArray<{ maxEdge: number; quality: number }> = [
  { maxEdge: 2000, quality: 0.85 },
  { maxEdge: 2000, quality: 0.7 },
  { maxEdge: 1600, quality: 0.7 },
  { maxEdge: 1200, quality: 0.65 },
  { maxEdge: 800, quality: 0.6 },
];

export const IMAGE_ERROR_MESSAGE = 'Could not read that image. Try another';

function readAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(reader.error ?? new Error('Could not read image'));
    reader.readAsDataURL(file);
  });
}

function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Could not decode image'));
    img.src = url;
  });
}

/** Returns a data URL small enough to store. Rejects if the browser can't decode the file. */
export async function prepareImage(file: File): Promise<string> {
  if (PASSTHROUGH_TYPES.has(file.type) && file.size * (4 / 3) + 100 <= MAX_DATA_URL_LENGTH) {
    return readAsDataUrl(file);
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await loadImage(objectUrl);
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas unavailable');

    for (const { maxEdge, quality } of ATTEMPTS) {
      const scale = Math.min(1, maxEdge / Math.max(img.naturalWidth, img.naturalHeight));
      canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
      canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
      // JPEG has no transparency, so flatten onto white
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      const dataUrl = canvas.toDataURL('image/jpeg', quality);
      if (dataUrl.startsWith('data:image/jpeg') && dataUrl.length <= MAX_DATA_URL_LENGTH) {
        return dataUrl;
      }
    }
    throw new Error('Image is too large');
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}
