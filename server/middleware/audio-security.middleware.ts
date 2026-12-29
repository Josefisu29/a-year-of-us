import type { AudioProviderId } from '../../src/audio/contracts/audio.types.ts';

export const ALLOWED_REMOTE_AUDIO_PROVIDERS = ['openverse', 'wikimedia'] as const;
export type RemoteAudioProviderId = (typeof ALLOWED_REMOTE_AUDIO_PROVIDERS)[number];

const PRIVATE_HOST_PATTERNS = [
  /^localhost$/i,
  /^127\./,
  /^10\./,
  /^0\./,
  /^169\.254\./,
  /^172\.(1[6-9]|2\d|3[0-1])\./,
  /^192\.168\./,
  /^100\.(6[4-9]|[7-9]\d|1[0-1]\d|12[0-7])\./,
  /^::1$/,
  /^\[::1\]$/,
  /^fc/i,
  /^fd/i,
  /^fe80:/i,
  /\.local$/i,
  /\.internal$/i,
];

export function isAllowedRemoteProvider(value: string): value is RemoteAudioProviderId {
  return (ALLOWED_REMOTE_AUDIO_PROVIDERS as readonly string[]).includes(value);
}

export function parseRequestedProviders(raw: unknown): {
  providers: RemoteAudioProviderId[];
  invalid: string[];
} {
  if (!raw || typeof raw !== 'string' || !raw.trim() || raw.trim().toLowerCase() === 'all') {
    return { providers: [...ALLOWED_REMOTE_AUDIO_PROVIDERS], invalid: [] };
  }
  const tokens = raw
    .split(',')
    .map(part => part.trim().toLowerCase())
    .filter(Boolean);
  const providers: RemoteAudioProviderId[] = [];
  const invalid: string[] = [];
  for (const token of tokens) {
    if (isAllowedRemoteProvider(token)) {
      if (!providers.includes(token)) providers.push(token);
    } else if (token !== 'local' && token !== 'techspace') {
      invalid.push(token);
    }
  }
  return { providers, invalid };
}

export function sanitizeAudioSearchQuery(raw: unknown): string {
  return String(raw ?? '')
    .replace(/[\u0000-\u001F\u007F]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 120);
}

export function parseBoundedInt(raw: unknown, fallback: number, min: number, max: number): number {
  const num = Number(raw);
  if (!Number.isFinite(num)) return fallback;
  return Math.max(min, Math.min(max, Math.floor(num)));
}

export function isValidProviderItemId(provider: AudioProviderId, id: string): boolean {
  const clean = String(id || '').trim();
  if (!clean || clean.length > 220) return false;
  if (/[\u0000-\u001F\u007F<>]/.test(clean)) return false;
  if (provider === 'openverse') {
    return /^[a-zA-Z0-9_-]{6,80}$/.test(clean);
  }
  if (provider === 'wikimedia') {
    return /^[a-zA-Z0-9_.:,\-()'/ %]{1,220}$/.test(clean);
  }
  return /^[a-zA-Z0-9_.:-]{1,120}$/.test(clean);
}

/**
 * Validates that an external URL uses HTTPS and targets a public host (no
 * loopback, link-local, metadata, or RFC1918 private addresses).
 */
export function isSafePublicHttpsUrl(rawUrl: unknown, allowedHostSuffixes?: string[]): boolean {
  if (typeof rawUrl !== 'string' || !rawUrl.trim()) return false;
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== 'https:') return false;
    if (parsed.username || parsed.password) return false;
    const host = parsed.hostname.toLowerCase();
    if (!host || !host.includes('.')) return false;
    for (const pattern of PRIVATE_HOST_PATTERNS) {
      if (pattern.test(host)) return false;
    }
    if (allowedHostSuffixes && allowedHostSuffixes.length > 0) {
      const matched = allowedHostSuffixes.some(
        suffix => host === suffix || host.endsWith(`.${suffix}`)
      );
      if (!matched) return false;
    }
    return true;
  } catch {
    return false;
  }
}

export function sanitizeExternalUrl(rawUrl: unknown): string | undefined {
  if (typeof rawUrl !== 'string') return undefined;
  const trimmed = rawUrl.trim();
  if (!isSafePublicHttpsUrl(trimmed)) return undefined;
  return trimmed;
}

/**
 * Strips all HTML tags and decodes common entities safely so untrusted remote
 * metadata (such as Wikimedia Commons extmetadata) can never inject HTML/scripts.
 */
export function stripHtmlToPlainText(raw: unknown, maxLength = 400): string {
  if (raw === null || raw === undefined) return '';
  const text = String(raw)
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&#(\d+);/g, (_m, dec) => {
      const code = Number(dec);
      return Number.isFinite(code) && code >= 32 && code <= 126 ? String.fromCharCode(code) : ' ';
    })
    .replace(/[\u0000-\u001F\u007F]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return text.slice(0, maxLength);
}

/**
 * Redacts potential secrets/tokens before any error message is returned or logged.
 */
export function redactSensitiveValues(message: string, secrets: Array<string | undefined> = []): string {
  let out = String(message || '');
  for (const secret of secrets) {
    if (secret && secret.length >= 6) {
      out = out.split(secret).join('[REDACTED]');
    }
  }
  out = out
    .replace(/Bearer\s+[A-Za-z0-9._~+/=-]+/gi, 'Bearer [REDACTED]')
    .replace(/(client_secret|access_token|api_key)=[^&\s]+/gi, '$1=[REDACTED]');
  return out;
}
