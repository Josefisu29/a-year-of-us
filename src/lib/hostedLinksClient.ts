import type { HostedLinkEntry, HostedLinkStatus, MediaAsset } from '../data/seed';
import { getMediaBlob } from './mediaStore';
import { buildCanonicalShareUrl, resolveCanonicalOrigin } from './shareEngine';

export type HostedExperiencePayload = {
  kind: 'hosted-wrapped' | 'hosted-campaign-recipient' | 'hosted-experience';
  version: number;
  title: string;
  ownerName: string;
  recipient?: string;
  year?: number;
  theme: string;
  templateId?: string;
  outputFormat?: string;
  story: Record<string, unknown>;
  scenes?: Array<Record<string, unknown>>;
  mediaIds: string[];
};

export type HostedViewerResponse = {
  requiresPassword: boolean;
  status: HostedLinkStatus;
  error?: string;
  meta?: {
    shareId: string;
    status: HostedLinkStatus;
    storageMode: 'guest-cloud' | 'registered-cloud';
    passwordProtected: boolean;
    title: string;
    ownerName: string;
    recipient?: string;
    version: number;
    createdAt: string;
    updatedAt: string;
    expiresAt?: string;
    revokedAt?: string;
  };
  payload?: HostedExperiencePayload;
  media?: Array<{
    id: string;
    name: string;
    mimeType: string;
    size: number;
    kind: 'image' | 'video' | 'audio';
    checksum: string;
    caption?: string;
  }>;
};

export function buildHostedLinkUrl(shareId: string): string {
  try {
    return buildCanonicalShareUrl({ type: 'hosted', resourceId: shareId });
  } catch {
    return `${resolveCanonicalOrigin()}/#hosted=${encodeURIComponent(shareId)}`;
  }
}

export async function publishHostedExperience(params: {
  storageMode: 'guest-cloud' | 'registered-cloud';
  ownerId?: string;
  sourceKind: 'wrapped' | 'campaign-recipient' | 'experience';
  sourceId: string;
  payload: HostedExperiencePayload;
  mediaAssets: MediaAsset[];
  retentionDays?: number;
  password?: string;
  campaignId?: string;
  campaignRecipientId?: string;
  consentAccepted: boolean;
  onProgress?: (pct: number, stepLabel: string) => void;
  signal?: AbortSignal;
}): Promise<HostedLinkEntry> {
  if (!params.consentAccepted) {
    throw new Error('Please confirm upload consent before publishing hosted content.');
  }
  params.onProgress?.(5, 'Creating hosted experience record…');

  const res = await fetch('/api/hosted/publish', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      storageMode: params.storageMode,
      ownerId: params.ownerId,
      payload: params.payload,
      retentionDays: params.retentionDays,
      password: params.password || undefined,
      campaignId: params.campaignId,
      campaignRecipientId: params.campaignRecipientId,
      consentAccepted: true,
    }),
    signal: params.signal,
  });

  if (!res.ok) {
    const err = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(err.error || `Failed to create hosted link (${res.status})`);
  }

  const created = (await res.json()) as {
    shareId: string;
    ownerToken: string;
    meta: {
      status: HostedLinkStatus;
      passwordProtected: boolean;
      version: number;
      createdAt: string;
      updatedAt: string;
      expiresAt?: string;
    };
  };

  let uploadedCount = 0;
  const totalMedia = params.mediaAssets.length;
  for (let i = 0; i < totalMedia; i += 1) {
    const asset = params.mediaAssets[i];
    const blob = await getMediaBlob(asset.id);
    if (!blob) continue;
    params.onProgress?.(
      15 + Math.round(((i + 0.3) / Math.max(1, totalMedia)) * 80),
      `Uploading media ${i + 1} of ${totalMedia}: ${asset.name}`
    );
    const upRes = await fetch(`/api/hosted/${encodeURIComponent(created.shareId)}/media/${encodeURIComponent(asset.id)}`, {
      method: 'PUT',
      headers: {
        'Content-Type': asset.mimeType || blob.type || 'application/octet-stream',
        'X-Owner-Token': created.ownerToken,
        'X-Media-Mime': asset.mimeType || blob.type || 'application/octet-stream',
        'X-Media-Name': encodeURIComponent(asset.name),
        ...(asset.caption ? { 'X-Media-Caption': encodeURIComponent(asset.caption) } : {}),
      },
      body: blob,
      signal: params.signal,
    });
    if (!upRes.ok) {
      const err = (await upRes.json().catch(() => ({}))) as { error?: string };
      throw new Error(err.error || `Media upload failed for ${asset.name}.`);
    }
    uploadedCount += 1;
    params.onProgress?.(15 + Math.round(((i + 1) / Math.max(1, totalMedia)) * 80), `Uploaded ${uploadedCount} of ${totalMedia}`);
  }

  params.onProgress?.(100, 'Hosted link ready.');
  return {
    shareId: created.shareId,
    ownerToken: created.ownerToken,
    title: params.payload.title,
    recipient: params.payload.recipient,
    sourceKind: params.sourceKind,
    sourceId: params.sourceId,
    storageMode: params.storageMode,
    status: created.meta.status,
    passwordProtected: created.meta.passwordProtected,
    version: created.meta.version,
    createdAt: created.meta.createdAt,
    updatedAt: created.meta.updatedAt,
    expiresAt: created.meta.expiresAt,
    mediaCount: uploadedCount,
  };
}

export async function fetchHostedExperience(shareId: string, accessToken?: string): Promise<HostedViewerResponse> {
  const res = await fetch(`/api/hosted/${encodeURIComponent(shareId)}`, {
    cache: 'no-store',
    headers: accessToken ? { Authorization: `Bearer ${accessToken}` } : {},
  });
  const body = (await res.json().catch(() => ({}))) as HostedViewerResponse;
  if (res.status === 401) {
    return {
      requiresPassword: true,
      status: 'password-protected',
      meta: body.meta,
      error: body.error || 'Password required.',
    };
  }
  if (!res.ok) {
    return {
      requiresPassword: false,
      status: body.status || (res.status === 410 ? 'revoked' : 'deleted'),
      meta: body.meta,
      error: body.error || 'This shared experience is unavailable.',
    };
  }
  return body;
}

export async function unlockHostedExperience(shareId: string, password: string): Promise<{ ok: true; accessToken: string } | { ok: false; error: string; retryAfterSec?: number }> {
  const res = await fetch(`/api/hosted/${encodeURIComponent(shareId)}/unlock`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ password }),
  });
  const body = (await res.json().catch(() => ({}))) as { unlocked?: boolean; accessToken?: string; error?: string; retryAfterSec?: number };
  if (!res.ok || !body.accessToken) {
    return { ok: false, error: body.error || 'Incorrect password.', retryAfterSec: body.retryAfterSec };
  }
  return { ok: true, accessToken: body.accessToken };
}

export async function fetchHostedMediaBlobUrl(shareId: string, mediaId: string, accessToken?: string): Promise<string> {
  const res = await fetch(`/api/hosted/${encodeURIComponent(shareId)}/media/${encodeURIComponent(mediaId)}`, {
    cache: 'no-store',
    headers: accessToken ? { Authorization: `Bearer ${accessToken}` } : {},
  });
  if (!res.ok) throw new Error(`Hosted media unavailable (${res.status})`);
  const blob = await res.blob();
  return URL.createObjectURL(blob);
}

export async function revokeHostedLinkApi(shareId: string, ownerToken: string): Promise<{ status: HostedLinkStatus; revokedAt?: string }> {
  const res = await fetch(`/api/hosted/${encodeURIComponent(shareId)}/revoke`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Owner-Token': ownerToken },
    body: JSON.stringify({ ownerToken }),
  });
  const body = (await res.json().catch(() => ({}))) as { meta?: { status: HostedLinkStatus; revokedAt?: string }; error?: string };
  if (!res.ok || !body.meta) throw new Error(body.error || 'Could not revoke hosted link.');
  return body.meta;
}

export async function republishHostedLinkApi(
  shareId: string,
  ownerToken: string,
  payload?: HostedExperiencePayload,
  retentionDays?: number
): Promise<{ status: HostedLinkStatus; version: number; expiresAt?: string; updatedAt: string }> {
  const res = await fetch(`/api/hosted/${encodeURIComponent(shareId)}/republish`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Owner-Token': ownerToken },
    body: JSON.stringify({ ownerToken, payload, retentionDays }),
  });
  const body = (await res.json().catch(() => ({}))) as {
    meta?: { status: HostedLinkStatus; version: number; expiresAt?: string; updatedAt: string };
    error?: string;
  };
  if (!res.ok || !body.meta) throw new Error(body.error || 'Could not republish hosted link.');
  return body.meta;
}

export async function updateHostedLinkPasswordApi(
  shareId: string,
  ownerToken: string,
  password: string | null
): Promise<{ status: HostedLinkStatus; passwordProtected: boolean; updatedAt: string }> {
  const res = await fetch(`/api/hosted/${encodeURIComponent(shareId)}/password`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Owner-Token': ownerToken },
    body: JSON.stringify({ ownerToken, password }),
  });
  const body = (await res.json().catch(() => ({}))) as {
    meta?: { status: HostedLinkStatus; passwordProtected: boolean; updatedAt: string };
    error?: string;
  };
  if (!res.ok || !body.meta) throw new Error(body.error || 'Could not update password.');
  return body.meta;
}

export async function deleteHostedLinkApi(shareId: string, ownerToken: string): Promise<void> {
  const res = await fetch(`/api/hosted/${encodeURIComponent(shareId)}`, {
    method: 'DELETE',
    headers: { 'X-Owner-Token': ownerToken },
  });
  if (!res.ok) {
    const body = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(body.error || 'Could not delete hosted link.');
  }
}

export async function refreshHostedStatuses(
  shareIds: string[]
): Promise<
  Record<
    string,
    {
      status: HostedLinkStatus;
      version?: number;
      passwordProtected?: boolean;
      expiresAt?: string;
      revokedAt?: string;
      updatedAt?: string;
    }
  >
> {
  if (!shareIds.length) return {};
  const res = await fetch('/api/hosted/batch-status', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ shareIds }),
  });
  if (!res.ok) return {};
  const body = (await res.json()) as {
    statuses: Record<
      string,
      {
        status: HostedLinkStatus;
        version?: number;
        passwordProtected?: boolean;
        expiresAt?: string;
        revokedAt?: string;
        updatedAt?: string;
      }
    >;
  };
  return body.statuses || {};
}
