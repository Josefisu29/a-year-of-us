import type { MediaAsset } from '../data/seed';
import { getMediaBlob, readFileAsDataUrl } from './mediaStore';

export const DEFAULT_EXPORT_IMAGE_MAX_EDGE = 1200;
export const DEFAULT_EXPORT_JPEG_QUALITY = 0.82;
export const DEFAULT_EXPORT_MAX_VIDEO_BYTES = 4 * 1024 * 1024;
export const DEFAULT_EXPORT_TOTAL_BYTES = 18 * 1024 * 1024;
export const SMALL_IMAGE_PASSTHROUGH_BYTES = 350 * 1024;

export function estimateDataUrlBytes(dataUrl: string): number {
  const comma = dataUrl.indexOf(',');
  const base64Length = comma >= 0 ? dataUrl.length - comma - 1 : dataUrl.length;
  return Math.max(0, Math.floor((base64Length * 3) / 4));
}

export async function downscaleImageBlob(
  blob: Blob,
  maxEdge = DEFAULT_EXPORT_IMAGE_MAX_EDGE,
  quality = DEFAULT_EXPORT_JPEG_QUALITY
): Promise<string> {
  if (typeof document === 'undefined' || typeof Image === 'undefined') {
    return readFileAsDataUrl(blob);
  }
  const objectUrl = URL.createObjectURL(blob);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Could not decode image for export.'));
      el.src = objectUrl;
    });
    const sourceW = img.naturalWidth || img.width;
    const sourceH = img.naturalHeight || img.height;
    if (!sourceW || !sourceH) {
      return readFileAsDataUrl(blob);
    }
    const longest = Math.max(sourceW, sourceH);
    const scale = longest > maxEdge ? maxEdge / longest : 1;
    const targetW = Math.max(1, Math.round(sourceW * scale));
    const targetH = Math.max(1, Math.round(sourceH * scale));
    if (scale === 1 && blob.size <= SMALL_IMAGE_PASSTHROUGH_BYTES) {
      return readFileAsDataUrl(blob);
    }
    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    try {
      const ctx = canvas.getContext('2d');
      if (!ctx) return readFileAsDataUrl(blob);
      ctx.fillStyle = '#fffefa';
      ctx.fillRect(0, 0, targetW, targetH);
      ctx.drawImage(img, 0, 0, targetW, targetH);
      return canvas.toDataURL('image/jpeg', quality);
    } finally {
      canvas.width = 0;
      canvas.height = 0;
    }
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export type EmbedMediaOptions = {
  maxImageEdge?: number;
  jpegQuality?: number;
  maxVideoBytes?: number;
  maxTotalBytes?: number;
  loadBlob?: (assetId: string) => Promise<Blob | null | undefined>;
  encodeImage?: (blob: Blob, maxEdge: number, quality: number) => Promise<string>;
  encodeRaw?: (blob: Blob) => Promise<string>;
};

export type EmbedMediaResult = {
  embedded: Map<string, string>;
  embeddedBytes: number;
  skipped: number;
};

/**
 * Memory-safe media embedder for standalone HTML keepsakes (Yearbooks, Albums, Letters).
 * Downscales oversized photos, caps raw video size, and enforces a total payload byte budget
 * so media-heavy exports never crash the browser tab.
 */
export async function embedMediaAssetsForHtml(
  assets: Array<Pick<MediaAsset, 'id' | 'kind'>>,
  options: EmbedMediaOptions = {}
): Promise<EmbedMediaResult> {
  const maxImageEdge = options.maxImageEdge ?? DEFAULT_EXPORT_IMAGE_MAX_EDGE;
  const jpegQuality = options.jpegQuality ?? DEFAULT_EXPORT_JPEG_QUALITY;
  const maxVideoBytes = options.maxVideoBytes ?? DEFAULT_EXPORT_MAX_VIDEO_BYTES;
  const maxTotalBytes = options.maxTotalBytes ?? DEFAULT_EXPORT_TOTAL_BYTES;
  const loadBlob = options.loadBlob ?? getMediaBlob;
  const encodeImage = options.encodeImage ?? downscaleImageBlob;
  const encodeRaw = options.encodeRaw ?? readFileAsDataUrl;

  const embedded = new Map<string, string>();
  let embeddedBytes = 0;
  let skipped = 0;

  for (const asset of assets) {
    let blob: Blob | null | undefined;
    try {
      blob = await loadBlob(asset.id);
    } catch {
      skipped++;
      continue;
    }
    if (!blob) {
      skipped++;
      continue;
    }
    if (asset.kind === 'video' && blob.size > maxVideoBytes) {
      skipped++;
      continue;
    }
    if (asset.kind !== 'image' && asset.kind !== 'video' && blob.size > maxVideoBytes) {
      skipped++;
      continue;
    }
    try {
      const dataUrl = asset.kind === 'image'
        ? await encodeImage(blob, maxImageEdge, jpegQuality)
        : await encodeRaw(blob);
      const bytes = estimateDataUrlBytes(dataUrl);
      if (embeddedBytes + bytes > maxTotalBytes) {
        skipped++;
        continue;
      }
      embedded.set(asset.id, dataUrl);
      embeddedBytes += bytes;
    } catch {
      skipped++;
    }
  }

  return { embedded, embeddedBytes, skipped };
}
