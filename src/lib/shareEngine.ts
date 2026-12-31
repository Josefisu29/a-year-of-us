export type ShareDestinationType =
  | 'home'
  | 'explore'
  | 'inbox'
  | 'memories'
  | 'events'
  | 'countdown'
  | 'celebration'
  | 'hosted'
  | 'rsvp'
  | 'circle'
  | 'campaign'
  | 'album'
  | 'guestbook'
  | 'profile'
  | 'wrapped';

export interface ShareDestination {
  type: ShareDestinationType;
  resourceId?: string;
  campaignId?: string;
  inviteToken?: string;
}

export interface SocialShareUrls {
  whatsapp: string;
  telegram: string;
  facebook: string;
  x: string;
  email: string;
}

export interface CreatedShareLink {
  shareId: string;
  refToken: string;
  ownerToken: string;
  canonicalUrl: string;
  canonicalPath: string;
  status: 'active' | 'revoked' | 'expired';
  expiresAt: string;
  attributionLabel: string;
}

export interface ResolvedShareAttribution {
  ok: boolean;
  shareId?: string;
  destination?: ShareDestination;
  canonicalPath?: string;
  attributionLabel?: string;
  referrerDisplayName?: string;
  attributed?: boolean;
  duplicate?: boolean;
  selfReferral?: boolean;
  reason?: string;
  message?: string;
}

export interface StoredLocalAttribution {
  shareId: string;
  refToken: string;
  destinationType: ShareDestinationType;
  resourceId?: string;
  attributionLabel: string;
  expiresAt: string;
  recordedAt: string;
}

export interface ShareAnalyticsSnapshot {
  totals: {
    totalLinks: number;
    activeLinks: number;
    expiredLinks: number;
    revokedLinks: number;
    generated: number;
    initiated: number;
    copied: number;
    nativeCompleted: number;
    opened: number;
    attributed: number;
    registered: number;
    converted: number;
    invalidAttempts: number;
    tamperedAttempts: number;
    selfReferralBlocks: number;
  };
  topDestinations: Array<{
    destinationType: ShareDestinationType;
    resourceId?: string;
    title?: string;
    links: number;
    opened: number;
    attributed: number;
    registered: number;
    converted: number;
  }>;
  topReferrers: Array<{
    referrerAlias: string;
    links: number;
    opened: number;
    attributed: number;
    registered: number;
    converted: number;
  }>;
  recentIssues: Array<{
    id: string;
    reason: string;
    shareId?: string;
    destinationType?: string;
    occurredAt: string;
  }>;
}

const SAFE_ID_RE = /^[a-zA-Z0-9_-]{2,128}$/;
const LOCAL_ATTRIBUTION_KEY = 'ayou_share_attribution_v1';

/**
 * Returns the canonical production origin. Prefers VITE_PUBLIC_APP_URL when configured
 * and valid; otherwise falls back to window.location.origin. Rejects unsafe schemes.
 */
export function resolveCanonicalOrigin(): string {
  const configured =
    (typeof import.meta !== 'undefined' &&
      (import.meta as { env?: Record<string, string | undefined> }).env?.VITE_PUBLIC_APP_URL) ||
    '';
  if (configured.trim()) {
    try {
      const parsed = new URL(configured.trim());
      if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
        return parsed.origin;
      }
    } catch {
      // Ignore malformed env value
    }
  }
  if (typeof window !== 'undefined' && window.location?.origin) {
    try {
      const parsed = new URL(window.location.origin);
      if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
        return parsed.origin;
      }
    } catch {
      // Fall through
    }
  }
  return 'https://ayearofus.app';
}

export function isSafeShareUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function buildCanonicalShareUrl(
  destination: ShareDestination,
  options?: { origin?: string; refToken?: string }
): string {
  const origin = (options?.origin || resolveCanonicalOrigin()).replace(/\/+$/, '');
  const id = (destination.resourceId || '').trim();
  const invite = (destination.inviteToken || '').trim();
  const ref = (options?.refToken || '').trim();

  let path = '/';
  switch (destination.type) {
    case 'home':
      path = '/';
      break;
    case 'explore':
      path = '/#explore';
      break;
    case 'inbox':
      path = '/#inbox';
      break;
    case 'memories':
      path = '/#memories';
      break;
    case 'events':
      path = '/#events';
      break;
    case 'countdown':
      if (!SAFE_ID_RE.test(id)) throw new Error('Invalid countdown identifier.');
      path = `/#countdown=${encodeURIComponent(id)}${invite && SAFE_ID_RE.test(invite) ? `&invite=${encodeURIComponent(invite)}` : ''}`;
      break;
    case 'celebration':
      if (!SAFE_ID_RE.test(id)) throw new Error('Invalid celebration identifier.');
      path = `/#countdown=${encodeURIComponent(id)}&view=celebration${invite && SAFE_ID_RE.test(invite) ? `&invite=${encodeURIComponent(invite)}` : ''}`;
      break;
    case 'hosted':
      if (!SAFE_ID_RE.test(id)) throw new Error('Invalid hosted link identifier.');
      path = `/#hosted=${encodeURIComponent(id)}`;
      break;
    case 'rsvp':
      if (!SAFE_ID_RE.test(id)) throw new Error('Invalid RSVP identifier.');
      path = `/#rsvp=${encodeURIComponent(id)}`;
      break;
    case 'circle':
      if (!SAFE_ID_RE.test(id)) throw new Error('Invalid circle identifier.');
      path = `/#live-circle=${encodeURIComponent(id)}`;
      break;
    case 'campaign':
      if (!SAFE_ID_RE.test(id)) throw new Error('Invalid campaign identifier.');
      path = `/#campaign=${encodeURIComponent(id)}`;
      break;
    case 'album':
      if (!SAFE_ID_RE.test(id)) throw new Error('Invalid album identifier.');
      path = `/#album=${encodeURIComponent(id)}`;
      break;
    case 'guestbook':
      if (!SAFE_ID_RE.test(id)) throw new Error('Invalid guestbook identifier.');
      path = `/#guestbook=${encodeURIComponent(id)}`;
      break;
    case 'profile':
      if (!SAFE_ID_RE.test(id)) throw new Error('Invalid profile identifier.');
      path = `/#profile=${encodeURIComponent(id)}`;
      break;
    case 'wrapped':
      if (!id) throw new Error('Invalid Wrapped share token.');
      path = `/#share=${encodeURIComponent(id)}`;
      break;
    default:
      throw new Error('Unsupported share destination.');
  }

  if (ref && /^sh_[a-zA-Z0-9_-]{8,32}\.[a-zA-Z0-9_-]{12,32}$/.test(ref)) {
    const sep = path.includes('#') ? '&' : '#';
    return `${origin}${path}${sep}ref=${encodeURIComponent(ref)}`;
  }
  return `${origin}${path}`;
}

export function generateShareMessage(destination: ShareDestination, title?: string): string {
  const cleanTitle = (title || '').trim();
  if (
    destination.type === 'celebration' ||
    (destination.type === 'countdown' && /new[- ]?year/i.test(`${destination.resourceId || ''} ${cleanTitle}`))
  ) {
    return cleanTitle
      ? `Join me in welcoming ${cleanTitle} with A Year of Us!`
      : 'Join me in welcoming 2027 with A Year of Us!';
  }
  switch (destination.type) {
    case 'countdown':
      return cleanTitle
        ? `Count down with me to ${cleanTitle} on A Year of Us.`
        : 'Count down together with me on A Year of Us.';
    case 'hosted':
      return cleanTitle
        ? `I shared “${cleanTitle}” with you on A Year of Us.`
        : 'I shared a personal keepsake with you on A Year of Us.';
    case 'rsvp':
      return cleanTitle
        ? `You are invited to ${cleanTitle}. RSVP on A Year of Us.`
        : 'You are invited to a celebration. RSVP on A Year of Us.';
    case 'circle':
      return cleanTitle
        ? `Join our shared Circle “${cleanTitle}” on A Year of Us.`
        : 'Join my shared Circle on A Year of Us.';
    case 'campaign':
      return cleanTitle
        ? `Take a look at ${cleanTitle} on A Year of Us.`
        : 'Take a look at this celebration collection on A Year of Us.';
    case 'wrapped':
      return cleanTitle
        ? `Read my “${cleanTitle}” story on A Year of Us.`
        : 'Read this shared story on A Year of Us.';
    case 'album':
    case 'memories':
      return cleanTitle
        ? `Sharing special memories from “${cleanTitle}” with you through A Year of Us.`
        : 'Sharing some special memories with you through A Year of Us.';
    case 'guestbook':
      return cleanTitle
        ? `Leave a note in the “${cleanTitle}” guestbook on A Year of Us.`
        : 'Leave a note in this guestbook on A Year of Us.';
    case 'events':
      return 'You are invited! Open the link to see the details and be part of the occasion.';
    case 'inbox':
      return 'Revisit saved celebration messages and keepsakes on A Year of Us.';
    case 'profile':
      return cleanTitle
        ? `View ${cleanTitle} on A Year of Us.`
        : 'View this public profile on A Year of Us.';
    case 'explore':
      return 'Explore upcoming celebrations and shared countdowns on A Year of Us.';
    default:
      return 'Moments we count together — join me on A Year of Us.';
  }
}

export function buildSocialShareUrls(params: {
  url: string;
  text: string;
  subject?: string;
}): SocialShareUrls {
  if (!isSafeShareUrl(params.url)) {
    throw new Error('Only HTTP/HTTPS share URLs can be shared.');
  }
  const combinedText = `${params.text.trim()} ${params.url}`.trim();
  const encodedUrl = encodeURIComponent(params.url);
  const encodedText = encodeURIComponent(params.text.trim());
  const encodedCombined = encodeURIComponent(combinedText);
  const encodedSubject = encodeURIComponent((params.subject || 'Shared from A Year of Us').trim());

  return {
    whatsapp: `https://wa.me/?text=${encodedCombined}`,
    telegram: `https://t.me/share/url?url=${encodedUrl}&text=${encodedText}`,
    facebook: `https://www.facebook.com/sharer/sharer.php?u=${encodedUrl}&quote=${encodedText}`,
    x: `https://twitter.com/intent/tweet?text=${encodedText}&url=${encodedUrl}`,
    email: `mailto:?subject=${encodedSubject}&body=${encodedCombined}`,
  };
}

export async function copyTextSafely(
  text: string
): Promise<{ ok: boolean; method: 'clipboard' | 'execCommand' | 'none'; error?: string }> {
  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return { ok: true, method: 'clipboard' };
    } catch {
      // Fall back to legacy textarea selection
    }
  }
  if (typeof document !== 'undefined') {
    try {
      const textarea = document.createElement('textarea');
      textarea.value = text;
      textarea.setAttribute('readonly', '');
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      const copied = document.execCommand('copy');
      document.body.removeChild(textarea);
      if (copied) return { ok: true, method: 'execCommand' };
    } catch {
      // Denied or unsupported
    }
  }
  return {
    ok: false,
    method: 'none',
    error: 'Clipboard access was denied. Please select and copy the link manually.',
  };
}

export async function triggerNativeShare(payload: {
  title: string;
  text: string;
  url: string;
}): Promise<'completed' | 'cancelled' | 'unsupported' | 'error'> {
  if (typeof navigator === 'undefined' || typeof navigator.share !== 'function') {
    return 'unsupported';
  }
  if (!isSafeShareUrl(payload.url)) return 'error';
  try {
    await navigator.share(payload);
    return 'completed';
  } catch (err) {
    if (err && typeof err === 'object' && 'name' in err && (err as { name?: string }).name === 'AbortError') {
      return 'cancelled';
    }
    return 'error';
  }
}

export function readShareRefFromUrl(
  search = typeof window !== 'undefined' ? window.location.search : '',
  hash = typeof window !== 'undefined' ? window.location.hash : '',
  pathname = typeof window !== 'undefined' ? window.location.pathname : ''
): string {
  const fromQuery = new URLSearchParams(search).get('ref')?.trim() || '';
  if (fromQuery) return fromQuery;
  const rawHash = hash.replace(/^#/, '');
  const match = rawHash.match(/(?:^|&)ref=([^&]+)/);
  if (match) {
    try {
      return decodeURIComponent(match[1]).trim();
    } catch {
      // ignore
    }
  }
  const sMatch = pathname.match(/^\/s\/([^/?#]+)$/i);
  if (sMatch) {
    try {
      return decodeURIComponent(sMatch[1]).trim();
    } catch {
      // ignore
    }
  }
  return '';
}

export function loadStoredAttributions(): StoredLocalAttribution[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(LOCAL_ATTRIBUTION_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    const nowMs = Date.now();
    return parsed.filter(
      (item): item is StoredLocalAttribution =>
        Boolean(item) &&
        typeof item === 'object' &&
        typeof (item as StoredLocalAttribution).refToken === 'string' &&
        new Date((item as StoredLocalAttribution).expiresAt).getTime() > nowMs
    );
  } catch {
    return [];
  }
}

function saveStoredAttribution(entry: StoredLocalAttribution): void {
  if (typeof window === 'undefined') return;
  try {
    const existing = loadStoredAttributions().filter(
      item =>
        !(
          item.destinationType === entry.destinationType &&
          (item.resourceId || 'root') === (entry.resourceId || 'root')
        )
    );
    window.localStorage.setItem(LOCAL_ATTRIBUTION_KEY, JSON.stringify([entry, ...existing].slice(0, 20)));
  } catch {
    // Ignore storage quota failures
  }
}

export async function createAttributedShareLink(params: {
  destination: ShareDestination;
  participantId?: string;
  showReferrerName?: boolean;
  displayName?: string;
  title?: string;
  ttlDays?: number;
  attributionModel?: 'first-touch' | 'last-touch';
}): Promise<CreatedShareLink> {
  const fallbackUrl = buildCanonicalShareUrl(params.destination);
  try {
    const res = await fetch('/api/shares', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(params),
    });
    const contentType = res.headers.get('content-type') || '';
    if (!res.ok || !contentType.includes('application/json')) {
      throw new Error('Share attribution service unavailable.');
    }
    return (await res.json()) as CreatedShareLink;
  } catch {
    // Static/serverless fallback: canonical URL still works without mandatory backend
    return {
      shareId: '',
      refToken: '',
      ownerToken: '',
      canonicalUrl: fallbackUrl,
      canonicalPath: fallbackUrl.replace(resolveCanonicalOrigin(), ''),
      status: 'active',
      expiresAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString(),
      attributionLabel:
        params.showReferrerName && params.displayName
          ? `Shared with you by ${params.displayName.replace(/[<>"'`]/g, '').trim().slice(0, 60)}.`
          : 'Someone shared this with you.',
    };
  }
}

export async function resolveIncomingShareRef(
  refToken: string,
  visitorId?: string
): Promise<ResolvedShareAttribution> {
  if (!refToken) return { ok: false, reason: 'invalid_id' };
  try {
    const res = await fetch('/api/shares/resolve', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ refToken, visitorId }),
    });
    const data = (await res.json().catch(() => ({}))) as ResolvedShareAttribution;
    if (res.ok && data.ok && data.destination && data.shareId) {
      saveStoredAttribution({
        shareId: data.shareId,
        refToken,
        destinationType: data.destination.type,
        resourceId: data.destination.resourceId,
        attributionLabel: data.attributionLabel || 'Someone shared this with you.',
        expiresAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString(),
        recordedAt: new Date().toISOString(),
      });
    }
    return data;
  } catch {
    return { ok: false, reason: 'network_error' };
  }
}

export async function trackShareClientEvent(params: {
  refToken?: string;
  eventType: 'initiated' | 'copied' | 'native_completed' | 'registered' | 'converted';
  visitorId?: string;
}): Promise<void> {
  if (!params.refToken) return;
  try {
    await fetch('/api/shares/event', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(params),
    });
  } catch {
    // Non-blocking telemetry
  }
}

export async function revokeShareLink(
  shareId: string,
  ownerToken: string
): Promise<{ ok: boolean; error?: string }> {
  if (!shareId || !ownerToken) {
    return { ok: false, error: 'Missing link ownership credential.' };
  }
  try {
    const res = await fetch(`/api/shares/${encodeURIComponent(shareId)}/revoke`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Owner-Token': ownerToken,
      },
      body: JSON.stringify({ ownerToken }),
    });
    if (!res.ok) {
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      return { ok: false, error: data.error || 'Could not revoke this link.' };
    }
    return { ok: true };
  } catch {
    return { ok: false, error: 'Network error while revoking share link.' };
  }
}

export async function fetchShareAdminAnalytics(adminToken: string): Promise<ShareAnalyticsSnapshot> {
  const res = await fetch('/api/shares/admin/analytics', {
    headers: { Authorization: `Bearer ${adminToken}` },
    cache: 'no-store',
  });
  if (!res.ok) {
    throw new Error(
      res.status === 401
        ? 'Administrator sign-in is required to view share analytics.'
        : 'Could not load share analytics.'
    );
  }
  return (await res.json()) as ShareAnalyticsSnapshot;
}
