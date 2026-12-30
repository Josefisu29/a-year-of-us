import type { CountdownEvent, CountdownSnapshot } from '../../types/countdown';
import {
  COUNTDOWN_CATEGORIES,
  COUNTDOWN_THEMES,
  formatCountdownCompact,
  getStageLabel,
} from './countdownEngine';
import { buildCanonicalShareUrl } from '../shareEngine';

export interface OpenGraphMetaBundle {
  title: string;
  description: string;
  url: string;
  siteName: string;
  type: 'website';
  imageWidth: number;
  imageHeight: number;
  imageAlt: string;
  privacyMasked: boolean;
  htmlMetaTags: string;
}

export function escapeHtmlAttr(value: string): string {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

export function slugifyOgFilename(title: string, fallbackId = 'countdown'): string {
  const cleaned = String(title || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  const safeFallback = String(fallbackId || 'countdown')
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '')
    .slice(0, 32);
  return `${cleaned || safeFallback || 'countdown'}-og-card.png`;
}

export function buildCountdownShareUrl(
  eventId: string,
  origin: string,
  _pathname = '/'
): string {
  const safeOrigin = String(origin || 'https://ayearofus.app').replace(/\/+$/, '');
  try {
    return buildCanonicalShareUrl({ type: 'countdown', resourceId: eventId }, { origin: safeOrigin });
  } catch {
    return `${safeOrigin}/#countdown=${encodeURIComponent(eventId)}`;
  }
}

export function buildOpenGraphMetaData(
  event: CountdownEvent,
  snapshot: CountdownSnapshot | null,
  shareUrl: string
): OpenGraphMetaBundle {
  const privacyMasked = event.privacy !== 'public';
  const siteName = 'A Year of Us';

  if (privacyMasked) {
    const title = `Private Celebration Invitation · ${siteName}`;
    const description =
      'You have been invited to count down to a shared personal milestone on A Year of Us.';
    const imageAlt = 'A Year of Us private celebration invitation preview card';
    const htmlMetaTags = [
      `<meta property="og:type" content="website" />`,
      `<meta property="og:site_name" content="${escapeHtmlAttr(siteName)}" />`,
      `<meta property="og:title" content="${escapeHtmlAttr(title)}" />`,
      `<meta property="og:description" content="${escapeHtmlAttr(description)}" />`,
      `<meta property="og:url" content="${escapeHtmlAttr(shareUrl)}" />`,
      `<meta property="og:image:width" content="1200" />`,
      `<meta property="og:image:height" content="630" />`,
      `<meta property="og:image:alt" content="${escapeHtmlAttr(imageAlt)}" />`,
      `<meta name="twitter:card" content="summary_large_image" />`,
      `<meta name="twitter:title" content="${escapeHtmlAttr(title)}" />`,
      `<meta name="twitter:description" content="${escapeHtmlAttr(description)}" />`,
    ].join('\n');

    return {
      title,
      description,
      url: shareUrl,
      siteName,
      type: 'website',
      imageWidth: 1200,
      imageHeight: 630,
      imageAlt,
      privacyMasked: true,
      htmlMetaTags,
    };
  }

  const compactTimer = snapshot ? formatCountdownCompact(snapshot) : '';
  const datePart = snapshot?.targetDateFormatted ? ` · ${snapshot.targetDateFormatted}` : '';
  const title = `${event.title} · ${siteName}`;
  const summarySource = (event.subtitle || event.description || 'Moments We Count Together.').trim();
  const description = compactTimer
    ? `${compactTimer} remaining${datePart}. ${summarySource}`.slice(0, 220)
    : `${summarySource}${datePart}`.slice(0, 220);
  const imageAlt = `${event.title} live countdown social preview card on ${siteName}`;

  const htmlMetaTags = [
    `<meta property="og:type" content="website" />`,
    `<meta property="og:site_name" content="${escapeHtmlAttr(siteName)}" />`,
    `<meta property="og:title" content="${escapeHtmlAttr(title)}" />`,
    `<meta property="og:description" content="${escapeHtmlAttr(description)}" />`,
    `<meta property="og:url" content="${escapeHtmlAttr(shareUrl)}" />`,
    `<meta property="og:image:width" content="1200" />`,
    `<meta property="og:image:height" content="630" />`,
    `<meta property="og:image:alt" content="${escapeHtmlAttr(imageAlt)}" />`,
    `<meta name="twitter:card" content="summary_large_image" />`,
    `<meta name="twitter:title" content="${escapeHtmlAttr(title)}" />`,
    `<meta name="twitter:description" content="${escapeHtmlAttr(description)}" />`,
  ].join('\n');

  return {
    title,
    description,
    url: shareUrl,
    siteName,
    type: 'website',
    imageWidth: 1200,
    imageHeight: 630,
    imageAlt,
    privacyMasked: false,
    htmlMetaTags,
  };
}

function pad2(n: number): string {
  return String(Math.max(0, Math.floor(n))).padStart(2, '0');
}

function wrapCanvasText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number
): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const lines: string[] = [];
  let current = '';

  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else {
      if (current) lines.push(current);
      current = word;
      if (lines.length === maxLines - 1) break;
    }
  }
  if (current && lines.length < maxLines) {
    lines.push(current);
  }
  if (lines.length === maxLines) {
    const lastIdx = maxLines - 1;
    let last = lines[lastIdx];
    while (ctx.measureText(last).width > maxWidth && last.length > 4) {
      last = `${last.slice(0, -2)}…`;
    }
    lines[lastIdx] = last;
  }
  return lines;
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

function loadImageElement(url: string): Promise<HTMLImageElement | null> {
  return new Promise(resolve => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.referrerPolicy = 'no-referrer';
    const timer = window.setTimeout(() => resolve(null), 4000);
    img.onload = () => {
      window.clearTimeout(timer);
      resolve(img);
    };
    img.onerror = () => {
      window.clearTimeout(timer);
      resolve(null);
    };
    img.src = url;
  });
}

function extractThemeStops(surfaceBg: string): [string, string, string] {
  const hexes = surfaceBg.match(/#[0-9a-fA-F]{6}/g) ?? [];
  const first = hexes[0];
  const second = hexes[1];
  const third = hexes[2];
  if (first && second && third) return [first, second, third];
  if (first && second) return [first, second, first];
  if (first) return [first, '#1d3c30', '#12241d'];
  return ['#132c24', '#21483d', '#162a23'];
}

/**
 * Generates an editorial 1200x630 Open Graph PNG data URL for any Living Countdown card.
 */
export async function renderOpenGraphCardDataUrl(
  event: CountdownEvent,
  snapshot: CountdownSnapshot | null,
  artworkUrl?: string | null
): Promise<string> {
  const width = 1200;
  const height = 630;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas rendering is unavailable in this browser.');

  const theme = COUNTDOWN_THEMES[event.visual.themeId] || COUNTDOWN_THEMES['personal-evergreen'];
  const [c0, c1, c2] = extractThemeStops(theme.surfaceBg);
  const privacyMasked = event.privacy !== 'public';

  // 1. Base editorial gradient
  const baseGrad = ctx.createLinearGradient(0, 0, width, height);
  baseGrad.addColorStop(0, c0);
  baseGrad.addColorStop(0.55, c1);
  baseGrad.addColorStop(1, c2);
  ctx.fillStyle = baseGrad;
  ctx.fillRect(0, 0, width, height);

  // 2. Optional cover-cropped event artwork (only for public events)
  if (artworkUrl && !privacyMasked) {
    const img = await loadImageElement(artworkUrl);
    if (img && img.naturalWidth > 0 && img.naturalHeight > 0) {
      const scale = Math.max(width / img.naturalWidth, height / img.naturalHeight);
      const drawW = img.naturalWidth * scale;
      const drawH = img.naturalHeight * scale;
      const dx = (width - drawW) / 2;
      const dy = (height - drawH) / 2;
      ctx.save();
      ctx.globalAlpha = 0.56;
      ctx.drawImage(img, dx, dy, drawW, drawH);
      ctx.restore();
    }
  }

  // 3. Ambient atmospheric light bloom
  const orb1 = ctx.createRadialGradient(width * 0.82, height * 0.2, 20, width * 0.82, height * 0.2, 420);
  orb1.addColorStop(0, theme.accentSoft);
  orb1.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = orb1;
  ctx.fillRect(0, 0, width, height);

  const orb2 = ctx.createRadialGradient(width * 0.16, height * 0.86, 10, width * 0.16, height * 0.86, 360);
  orb2.addColorStop(0, 'rgba(246, 224, 174, 0.16)');
  orb2.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = orb2;
  ctx.fillRect(0, 0, width, height);

  // 4. Legibility scrim
  const scrim = ctx.createLinearGradient(0, 0, 0, height);
  scrim.addColorStop(0, 'rgba(8, 15, 13, 0.58)');
  scrim.addColorStop(0.5, 'rgba(8, 15, 13, 0.44)');
  scrim.addColorStop(1, 'rgba(8, 15, 13, 0.86)');
  ctx.fillStyle = scrim;
  ctx.fillRect(0, 0, width, height);

  // 5. Refined editorial border frame
  ctx.strokeStyle = 'rgba(226, 188, 114, 0.42)';
  ctx.lineWidth = 2;
  drawRoundedRect(ctx, 32, 32, width - 64, height - 64, 24);
  ctx.stroke();

  // 6. Top header row: Brand + Category/Stage
  const categoryName =
    COUNTDOWN_CATEGORIES.find(c => c.id === event.category)?.label || event.category;
  ctx.fillStyle = theme.accent;
  ctx.font = '600 17px system-ui, -apple-system, BlinkMacSystemFont, sans-serif';
  ctx.textBaseline = 'top';
  ctx.fillText('A YEAR OF US  ·  MOMENTS WE COUNT TOGETHER', 76, 72);

  const topRightLabel = privacyMasked
    ? 'PRIVATE INVITATION'
    : `${categoryName.toUpperCase()}${snapshot ? `  ·  ${getStageLabel(snapshot.stage).toUpperCase()}` : ''}`;
  ctx.textAlign = 'right';
  ctx.fillStyle = 'rgba(255, 250, 240, 0.78)';
  ctx.font = '600 15px system-ui, -apple-system, BlinkMacSystemFont, sans-serif';
  ctx.fillText(topRightLabel, width - 76, 74);
  ctx.textAlign = 'left';

  // 7. Title & subtitle
  const displayTitle = privacyMasked ? 'You’re invited to count down together' : event.title;
  const displaySubtitle = privacyMasked
    ? 'Open your private invitation link to enter the live celebration stage.'
    : event.subtitle || event.description || '';

  ctx.fillStyle = theme.textPrimary || '#fdfbf6';
  ctx.font = '700 58px Georgia, "Times New Roman", serif';
  const titleLines = wrapCanvasText(ctx, displayTitle, width - 152, 2);
  let cursorY = 128;
  for (const line of titleLines) {
    ctx.fillText(line, 76, cursorY);
    cursorY += 68;
  }

  if (displaySubtitle) {
    ctx.fillStyle = theme.textMuted || 'rgba(242, 236, 224, 0.86)';
    ctx.font = '400 23px system-ui, -apple-system, BlinkMacSystemFont, sans-serif';
    const subLines = wrapCanvasText(ctx, displaySubtitle, width - 160, 2);
    cursorY += 6;
    for (const line of subLines) {
      ctx.fillText(line, 76, cursorY);
      cursorY += 32;
    }
  }

  // 8. Live countdown tiles
  const tilesY = 344;
  const tilesH = 148;
  if (!privacyMasked && snapshot && !snapshot.isInvalidDate) {
    const units = [
      { value: String(snapshot.days), label: 'DAYS' },
      { value: pad2(snapshot.hours), label: 'HOURS' },
      { value: pad2(snapshot.minutes), label: 'MINUTES' },
      { value: pad2(snapshot.seconds), label: 'SECONDS' },
    ];
    const gap = 22;
    const totalW = width - 152;
    const tileW = (totalW - gap * 3) / 4;

    units.forEach((u, idx) => {
      const tx = 76 + idx * (tileW + gap);
      drawRoundedRect(ctx, tx, tilesY, tileW, tilesH, 18);
      ctx.fillStyle = 'rgba(10, 18, 15, 0.56)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.22)';
      ctx.lineWidth = 1.5;
      ctx.stroke();

      ctx.textAlign = 'center';
      ctx.fillStyle = '#ffffff';
      ctx.font = '700 60px Georgia, "Times New Roman", serif';
      ctx.fillText(u.value, tx + tileW / 2, tilesY + 30);

      ctx.fillStyle = theme.accent;
      ctx.font = '600 15px system-ui, -apple-system, BlinkMacSystemFont, sans-serif';
      ctx.fillText(u.label, tx + tileW / 2, tilesY + 106);
    });
    ctx.textAlign = 'left';
  } else {
    drawRoundedRect(ctx, 76, tilesY + 16, width - 152, 112, 18);
    ctx.fillStyle = 'rgba(10, 18, 15, 0.52)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(226, 188, 114, 0.35)';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.fillStyle = '#fdfbf6';
    ctx.font = '600 28px Georgia, "Times New Roman", serif';
    ctx.fillText(
      privacyMasked ? 'Protected invitation link · Live countdown inside' : 'Living Celebration Stage',
      110,
      tilesY + 56
    );
  }

  // 9. Footer metadata strip
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.16)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(76, 526);
  ctx.lineTo(width - 76, 526);
  ctx.stroke();

  const leftFooter = privacyMasked
    ? 'Shared via A Year of Us'
    : snapshot
      ? `${snapshot.targetDateFormatted} · ${snapshot.targetTimeFormatted} (${snapshot.effectiveTimeZone})`
      : event.locationLabel;
  ctx.fillStyle = 'rgba(253, 251, 246, 0.88)';
  ctx.font = '500 19px system-ui, -apple-system, BlinkMacSystemFont, sans-serif';
  ctx.fillText(leftFooter, 76, 548);

  const rightFooter = privacyMasked
    ? 'Open Graph Social Card · 1200×630'
    : event.metrics.verifiedParticipants > 0
      ? `${event.metrics.verifiedParticipants.toLocaleString()} counting down together`
      : `${event.locationLabel} · Join the countdown`;
  ctx.textAlign = 'right';
  ctx.fillStyle = theme.accent;
  ctx.font = '600 19px system-ui, -apple-system, BlinkMacSystemFont, sans-serif';
  ctx.fillText(rightFooter, width - 76, 548);
  ctx.textAlign = 'left';

  return canvas.toDataURL('image/png');
}

export function downloadOpenGraphCardPng(dataUrl: string, filename: string): void {
  const link = document.createElement('a');
  link.href = dataUrl;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}

export async function copyOpenGraphCardPng(
  dataUrl: string,
  fallbackFilename: string
): Promise<'copied' | 'downloaded'> {
  try {
    if (
      typeof navigator !== 'undefined' &&
      navigator.clipboard &&
      'write' in navigator.clipboard &&
      typeof ClipboardItem !== 'undefined'
    ) {
      const res = await fetch(dataUrl);
      const blob = await res.blob();
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
      return 'copied';
    }
  } catch {
    // Fallback to direct download below
  }
  downloadOpenGraphCardPng(dataUrl, fallbackFilename);
  return 'downloaded';
}
