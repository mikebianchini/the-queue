/**
 * Downloads a data-URL or remote image directly to the user's device.
 */
export async function downloadImage(url: string, baseName = 'the-queue-image'): Promise<void> {
  const safeBase = baseName
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48) || 'the-queue-image';

  // Data URL (base64 / inline)
  if (url.startsWith('data:')) {
    const mimeMatch = url.match(/^data:image\/([a-zA-Z0-9.+-]+);/);
    let ext = (mimeMatch?.[1] || 'png').toLowerCase();
    if (ext === 'jpeg') ext = 'jpg';
    if (ext === 'svg+xml') ext = 'svg';
    triggerAnchorDownload(url, `${safeBase}.${ext}`);
    return;
  }

  // Remote URL — fetch as blob for reliable download filename
  try {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const blob = await res.blob();
    const mimeExt = blob.type.split('/')[1]?.replace('jpeg', 'jpg').replace('svg+xml', 'svg') || 'png';
    const objectUrl = URL.createObjectURL(blob);
    triggerAnchorDownload(objectUrl, `${safeBase}.${mimeExt}`);
    window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1500);
  } catch {
    // Fallback if cross-origin prevents blob fetch
    window.open(url, '_blank', 'noopener,noreferrer');
  }
}

function triggerAnchorDownload(href: string, filename: string): void {
  const link = document.createElement('a');
  link.href = href;
  link.download = filename;
  link.rel = 'noopener';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}
