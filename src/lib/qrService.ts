import QRCode from 'qrcode';

export type QrTheme = 'light' | 'dark' | 'editorial';
export type QrErrorCorrection = 'M' | 'Q' | 'H';

export type QrRenderOptions = {
  url: string;
  theme?: QrTheme;
  errorCorrection?: QrErrorCorrection;
  width?: number;
  margin?: number;
  includeBrandMark?: boolean;
};

export type QrPalette = {
  dark: string;
  light: string;
  badgeBg: string;
  badgeText: string;
  border: string;
};

export function getQrPalette(theme: QrTheme): QrPalette {
  switch (theme) {
    case 'dark':
      return { dark: '#f7f4ec', light: '#0f1829', badgeBg: '#0f1829', badgeText: '#e5c477', border: '#e5c477' };
    case 'editorial':
      return { dark: '#1e3e34', light: '#faf7f0', badgeBg: '#faf7f0', badgeText: '#21483d', border: '#c6a66e' };
    default:
      return { dark: '#111827', light: '#ffffff', badgeBg: '#ffffff', badgeText: '#21483d', border: '#21483d' };
  }
}

export function validateQrUrl(url: string): { ok: true; normalized: string } | { ok: false; error: string } {
  const trimmed = url.trim();
  if (!trimmed) return { ok: false, error: 'A valid share link is required to generate a QR code.' };
  if (trimmed.length > 2800) {
    return {
      ok: false,
      error: 'This link is too long for a reliable scannable QR code. Publish a hosted link (short URL) instead of a long fragment link.',
    };
  }
  if (!/^https?:\/\//i.test(trimmed)) {
    return { ok: false, error: 'QR links must start with http:// or https://.' };
  }
  return { ok: true, normalized: trimmed };
}

/**
 * Generates a scannable SVG QR code string locally (no external network call).
 * Uses Error Correction H (30% redundancy) when brand badge overlay is enabled so
 * standard phone cameras reliably scan the code.
 */
export async function generateQrSvg(options: QrRenderOptions): Promise<string> {
  const check = validateQrUrl(options.url);
  if (!check.ok) throw new Error(check.error);

  const theme = options.theme || 'light';
  const palette = getQrPalette(theme);
  const ecl: QrErrorCorrection = options.includeBrandMark ? 'H' : options.errorCorrection || 'H';
  const margin = Math.max(4, options.margin ?? 4);

  const rawSvg = await QRCode.toString(check.normalized, {
    type: 'svg',
    errorCorrectionLevel: ecl,
    margin,
    color: {
      dark: palette.dark,
      light: palette.light,
    },
  });

  if (!options.includeBrandMark) return rawSvg;

  // Safely embed a compact centered brand emblem (<14% area, well within H-level 30% recovery)
  const viewBoxMatch = rawSvg.match(/viewBox="0 0 (\d+(?:\.\d+)?) (\d+(?:\.\d+)?)"/);
  const size = viewBoxMatch ? Number(viewBoxMatch[1]) : 41;
  const cx = size / 2;
  const badgeRadius = size * 0.11;
  const emblem = `<g aria-hidden="true"><circle cx="${cx}" cy="${cx}" r="${badgeRadius.toFixed(2)}" fill="${palette.badgeBg}" stroke="${palette.border}" stroke-width="${(size * 0.015).toFixed(2)}"/><text x="${cx}" y="${(cx + badgeRadius * 0.36).toFixed(2)}" text-anchor="middle" font-size="${(badgeRadius * 1.15).toFixed(2)}" font-family="Georgia,serif" fill="${palette.badgeText}">✳</text></g>`;
  return rawSvg.replace('</svg>', `${emblem}</svg>`);
}

/**
 * Generates a high-resolution PNG Data URL locally. Works in browser Canvas and Node.
 */
export async function generateQrPngDataUrl(options: QrRenderOptions): Promise<string> {
  const check = validateQrUrl(options.url);
  if (!check.ok) throw new Error(check.error);

  const theme = options.theme || 'light';
  const palette = getQrPalette(theme);
  const ecl: QrErrorCorrection = options.includeBrandMark ? 'H' : options.errorCorrection || 'H';
  const width = Math.max(256, Math.min(1200, options.width ?? 512));
  const margin = Math.max(4, options.margin ?? 4);

  const baseDataUrl = await QRCode.toDataURL(check.normalized, {
    errorCorrectionLevel: ecl,
    width,
    margin,
    color: {
      dark: palette.dark,
      light: palette.light,
    },
  });

  if (!options.includeBrandMark || typeof document === 'undefined') {
    return baseDataUrl;
  }

  return new Promise<string>((resolve) => {
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = width;
      const ctx = canvas.getContext('2d');
      if (!ctx) return resolve(baseDataUrl);
      ctx.drawImage(img, 0, 0, width, width);
      const r = width * 0.085;
      ctx.save();
      ctx.beginPath();
      ctx.arc(width / 2, width / 2, r, 0, Math.PI * 2);
      ctx.fillStyle = palette.badgeBg;
      ctx.fill();
      ctx.lineWidth = Math.max(2, width * 0.008);
      ctx.strokeStyle = palette.border;
      ctx.stroke();
      ctx.fillStyle = palette.badgeText;
      ctx.font = `600 ${Math.round(r * 1.15)}px Georgia, serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('✳', width / 2, width / 2 + 1);
      ctx.restore();
      resolve(canvas.toDataURL('image/png'));
    };
    img.onerror = () => resolve(baseDataUrl);
    img.src = baseDataUrl;
  });
}

export function buildPrintableQrSheetHtml(params: {
  title: string;
  subtitle?: string;
  recipient?: string;
  url: string;
  qrSvg: string;
}): string {
  const esc = (v: string) => v.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] || c));
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${esc(params.title)} · QR Keepsake</title><style>
    *{box-sizing:border-box}body{margin:0;background:#f7f5ef;color:#1e3a31;font:15px/1.6 'DM Sans',system-ui,sans-serif;display:grid;place-items:center;min-height:100vh;padding:28px}
    .card{background:#fffefa;border:1px solid #d9d1c2;border-radius:20px;max-width:480px;width:100%;padding:36px 32px;text-align:center;box-shadow:0 16px 40px rgba(24,42,35,.08)}
    .eyebrow{font-size:11px;letter-spacing:.2em;text-transform:uppercase;color:#a07f47;font-weight:700}
    h1{font:600 28px/1.2 Georgia,serif;margin:10px 0 8px}
    .sub{color:#5a655e;margin:0 0 22px}
    .qr{width:260px;height:260px;margin:0 auto 20px;padding:12px;background:#fff;border:1px solid #e6dfd0;border-radius:16px}
    .qr svg{width:100%;height:100%;display:block}
    .url{font-size:11px;word-break:break-all;color:#6b746d;background:#f6f3eb;padding:10px 12px;border-radius:10px}
    footer{margin-top:20px;font-size:10px;letter-spacing:.14em;color:#8e8677;text-transform:uppercase}
    @media print{body{background:#fff;padding:0}.card{box-shadow:none;border:1px solid #ccc}}
  </style></head><body><main class="card">
    <div class="eyebrow">A YEAR OF US · SCAN TO OPEN</div>
    <h1>${esc(params.title)}</h1>
    ${params.recipient ? `<p class="sub">Prepared for ${esc(params.recipient)}</p>` : params.subtitle ? `<p class="sub">${esc(params.subtitle)}</p>` : ''}
    <div class="qr">${params.qrSvg}</div>
    <p class="url">${esc(params.url)}</p>
    <footer>Every Moment. Every Person. Every Reason to Be Grateful.</footer>
  </main></body></html>`;
}
