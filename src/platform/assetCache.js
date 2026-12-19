import { isNative, mkdir, readBinary, writeBinary } from './native.js';

const blobUrlCache = new Map();

function joinPath(base, rel) {
  const cleanBase = base.replace(/[\\/]+$/, '');
  const cleanRel = rel.replace(/^[\\/]+/, '').replace(/\\/g, '/');
  return `${cleanBase}/${cleanRel}`;
}

function guessMime(path) {
  const ext = path.split('.').pop()?.toLowerCase() || '';
  if (ext === 'jpg' || ext === 'jpeg') return 'image/jpeg';
  if (ext === 'webp') return 'image/webp';
  if (ext === 'gif') return 'image/gif';
  if (ext === 'svg') return 'image/svg+xml';
  return 'image/png';
}

export function revokeAllAssetUrls() {
  for (const url of blobUrlCache.values()) {
    URL.revokeObjectURL(url);
  }
  blobUrlCache.clear();
}

export async function saveImageAttachment(vaultPath, blob) {
  const ext = (blob.type.split('/')[1] || 'png').replace('jpeg', 'jpg').replace(/[^a-z0-9]/gi, '');
  const fileName = `img-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}.${ext}`;
  const relPath = `attachments/${fileName}`;

  if (isNative() && vaultPath) {
    const dir = joinPath(vaultPath, 'attachments');
    await mkdir(dir);
    const buffer = await blob.arrayBuffer();
    await writeBinary(joinPath(vaultPath, relPath), buffer);
    const url = URL.createObjectURL(blob);
    blobUrlCache.set(relPath, url);
    return { relPath, src: url };
  }

  // Browser / non-vault fallback: return data URL
  const dataUrl = await new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.readAsDataURL(blob);
  });
  return { relPath: dataUrl, src: dataUrl };
}

export async function resolveImageUrl(vaultPath, relPath) {
  if (!relPath) return '';
  if (relPath.startsWith('data:') || relPath.startsWith('blob:') || relPath.startsWith('http')) {
    return relPath;
  }
  if (blobUrlCache.has(relPath)) return blobUrlCache.get(relPath);
  if (!isNative() || !vaultPath) return '';

  try {
    const buffer = await readBinary(joinPath(vaultPath, relPath));
    if (!buffer) return '';
    const blob = new Blob([buffer], { type: guessMime(relPath) });
    const url = URL.createObjectURL(blob);
    blobUrlCache.set(relPath, url);
    return url;
  } catch {
    return '';
  }
}

export async function hydrateImages(containerEl, vaultPath) {
  if (!containerEl) return;
  const imgs = containerEl.querySelectorAll('img[data-bn-asset]');
  for (const img of imgs) {
    const rel = img.getAttribute('data-bn-asset');
    if (!rel) continue;
    const url = await resolveImageUrl(vaultPath, rel);
    if (url && img.getAttribute('src') !== url) {
      img.setAttribute('src', url);
    }
  }
}
