import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import type { Celebration, Workspace } from '../data/seed';
import { migrateWorkspace } from './localStore';
import { countWorkspaceRecords } from './workspaceAnalytics';
import { auth, db, handleFirestoreError, OperationType } from './firebase';

const VALID_THEMES = new Set(['evergreen', 'champagne', 'cranberry', 'midnight', 'linen', 'terracotta']);
const safeTheme = (theme: string | undefined): string => (theme && VALID_THEMES.has(theme) ? theme : 'evergreen');

function safeId(prefix: string): string {
  return `${prefix}-${crypto.randomUUID().replace(/[^a-zA-Z0-9_-]/g, '')}`.slice(0, 64);
}

function timestampToIso(value: unknown): string {
  if (value instanceof Timestamp) return value.toDate().toISOString();
  if (value && typeof value === 'object' && 'toDate' in value && typeof (value as { toDate: () => Date }).toDate === 'function') {
    return (value as { toDate: () => Date }).toDate().toISOString();
  }
  return typeof value === 'string' ? value : new Date().toISOString();
}

/**
 * Strips inline base64 data URLs before syncing to Firestore so documents stay
 * well under the 1 MB Firestore document limit while preserving all structured records.
 */
function stripInlinePhotos(workspace: Workspace): Workspace {
  return {
    ...workspace,
    experiences: workspace.experiences.map(e =>
      e.photo && e.photo.startsWith('data:') ? { ...e, photo: undefined } : e
    ),
    memories: workspace.memories.map(m =>
      m.photo && m.photo.startsWith('data:') ? { ...m, photo: undefined } : m
    ),
  };
}

/**
 * Preserves local-only inline photo strings when pulling a cloud snapshot onto a device.
 */
function restoreLocalInlinePhotos(remote: Workspace, local: Workspace): Workspace {
  const localExpPhotos = new Map(local.experiences.filter(e => e.photo).map(e => [e.id, e.photo]));
  const localMemPhotos = new Map(local.memories.filter(m => m.photo).map(m => [m.id, m.photo]));
  return {
    ...remote,
    experiences: remote.experiences.map(e => (!e.photo && localExpPhotos.has(e.id) ? { ...e, photo: localExpPhotos.get(e.id) } : e)),
    memories: remote.memories.map(m => (!m.photo && localMemPhotos.has(m.id) ? { ...m, photo: localMemPhotos.get(m.id) } : m)),
  };
}

// ---------------------------------------------------------------------------
// 1. Private User Workspace Cloud Sync (/users/{uid}/workspaces/primary)
// ---------------------------------------------------------------------------

export async function pushWorkspaceToCloud(uid: string, workspace: Workspace): Promise<string> {
  const path = `users/${uid}/workspaces/primary`;
  const ref = doc(db, 'users', uid, 'workspaces', 'primary');
  const sanitized = stripInlinePhotos(workspace);
  const recordCount = countWorkspaceRecords(sanitized);
  const ownerDisplayName = (workspace.ownerDisplayName || auth.currentUser?.displayName || '').trim().slice(0, 100);
  const workspaceName = (workspace.workspaceName || 'My Year of Us').trim().slice(0, 120) || 'My Year of Us';

  // Ensure plain JSON-safe object (strip undefined fields that Firestore rejects)
  const plainData = JSON.parse(JSON.stringify(sanitized)) as Record<string, unknown>;

  try {
    const existingSnap = await getDoc(ref);
    if (existingSnap.exists()) {
      await updateDoc(ref, {
        workspaceName,
        ownerDisplayName,
        schemaVersion: 3,
        recordCount,
        data: plainData,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        ownerId: uid,
        workspaceName,
        ownerDisplayName,
        schemaVersion: 3,
        recordCount,
        data: plainData,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    return new Date().toISOString();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function pullWorkspaceFromCloud(uid: string, currentLocal: Workspace): Promise<{ workspace: Workspace; updatedAt: string } | null> {
  const path = `users/${uid}/workspaces/primary`;
  const ref = doc(db, 'users', uid, 'workspaces', 'primary');
  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) return null;
    const raw = snap.data();
    const migrated = migrateWorkspace(raw.data);
    if (!migrated) throw new Error('Cloud workspace data could not be validated.');
    const merged = restoreLocalInlinePhotos(migrated, currentLocal);
    const updatedAt = timestampToIso(raw.updatedAt);
    return {
      workspace: {
        ...merged,
        lastCloudSyncAt: updatedAt,
        cloudSyncEnabled: true,
      },
      updatedAt,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

// ---------------------------------------------------------------------------
// 2. Live Collaborative Circles (/liveCircles/{circleId})
// ---------------------------------------------------------------------------

export type LiveCircleRecord = {
  id: string;
  ownerId: string;
  ownerName: string;
  name: string;
  description: string;
  theme: string;
  defaultInviteRole: 'contributor' | 'viewer';
  status: 'active' | 'archived';
  createdAt: string;
  updatedAt: string;
};

export type LiveCircleMemberRecord = {
  uid: string;
  circleId: string;
  displayName: string;
  role: 'owner' | 'contributor' | 'viewer';
  joinedAt: string;
};

export type LiveCircleContributionRecord = {
  id: string;
  circleId: string;
  authorId: string;
  authorName: string;
  title: string;
  message: string;
  createdAt: string;
};

export async function createLiveCircle(params: {
  uid: string;
  ownerName: string;
  name: string;
  description: string;
  theme: string;
  defaultInviteRole: 'contributor' | 'viewer';
}): Promise<LiveCircleRecord> {
  const circleId = safeId('lc');
  const path = `liveCircles/${circleId}`;
  const circleRef = doc(db, 'liveCircles', circleId);
  const memberRef = doc(db, 'liveCircles', circleId, 'members', params.uid);

  const cleanOwnerName = (params.ownerName || 'Workspace Owner').trim().slice(0, 80) || 'Workspace Owner';
  const cleanName = params.name.trim().slice(0, 120);
  const cleanDescription = params.description.trim().slice(0, 500);
  const theme = safeTheme(params.theme);

  try {
    // Atomic batch satisfies firestore.rules existsAfter() check
    const batch = writeBatch(db);
    batch.set(circleRef, {
      ownerId: params.uid,
      ownerName: cleanOwnerName,
      name: cleanName,
      description: cleanDescription,
      theme,
      defaultInviteRole: params.defaultInviteRole,
      status: 'active',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.set(memberRef, {
      uid: params.uid,
      circleId,
      displayName: cleanOwnerName,
      role: 'owner',
      joinedAt: serverTimestamp(),
    });
    await batch.commit();
    const now = new Date().toISOString();
    return {
      id: circleId,
      ownerId: params.uid,
      ownerName: cleanOwnerName,
      name: cleanName,
      description: cleanDescription,
      theme,
      defaultInviteRole: params.defaultInviteRole,
      status: 'active',
      createdAt: now,
      updatedAt: now,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function getLiveCircle(circleId: string): Promise<LiveCircleRecord | null> {
  const path = `liveCircles/${circleId}`;
  try {
    const snap = await getDoc(doc(db, 'liveCircles', circleId));
    if (!snap.exists()) return null;
    const d = snap.data();
    return {
      id: snap.id,
      ownerId: String(d.ownerId || ''),
      ownerName: String(d.ownerName || ''),
      name: String(d.name || ''),
      description: String(d.description || ''),
      theme: String(d.theme || 'evergreen'),
      defaultInviteRole: d.defaultInviteRole === 'viewer' ? 'viewer' : 'contributor',
      status: d.status === 'archived' ? 'archived' : 'active',
      createdAt: timestampToIso(d.createdAt),
      updatedAt: timestampToIso(d.updatedAt),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function listOwnedLiveCircles(uid: string): Promise<LiveCircleRecord[]> {
  const path = 'liveCircles';
  try {
    const q = query(collection(db, 'liveCircles'), where('ownerId', '==', uid));
    const snap = await getDocs(q);
    return snap.docs.map(item => {
      const d = item.data();
      return {
        id: item.id,
        ownerId: String(d.ownerId || ''),
        ownerName: String(d.ownerName || ''),
        name: String(d.name || ''),
        description: String(d.description || ''),
        theme: String(d.theme || 'evergreen'),
        defaultInviteRole: d.defaultInviteRole === 'viewer' ? 'viewer' : 'contributor',
        status: d.status === 'archived' ? 'archived' : 'active',
        createdAt: timestampToIso(d.createdAt),
        updatedAt: timestampToIso(d.updatedAt),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function joinLiveCircle(circleId: string, uid: string, displayName: string): Promise<LiveCircleRecord> {
  const circle = await getLiveCircle(circleId);
  if (!circle) throw new Error('This Live Circle was not found or has been removed.');
  if (circle.status === 'archived') throw new Error('This Live Circle is archived and no longer accepts new members.');

  const memberPath = `liveCircles/${circleId}/members/${uid}`;
  const memberRef = doc(db, 'liveCircles', circleId, 'members', uid);
  try {
    const existing = await getDoc(memberRef);
    if (!existing.exists()) {
      await setDoc(memberRef, {
        uid,
        circleId,
        displayName: (displayName || 'Circle Guest').trim().slice(0, 80) || 'Circle Guest',
        role: circle.defaultInviteRole,
        joinedAt: serverTimestamp(),
      });
    }
    return circle;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, memberPath);
  }
}

export async function addLiveCircleContribution(params: {
  circleId: string;
  uid: string;
  authorName: string;
  title: string;
  message: string;
}): Promise<void> {
  const contribId = safeId('contrib');
  const path = `liveCircles/${params.circleId}/contributions/${contribId}`;
  try {
    await setDoc(doc(db, 'liveCircles', params.circleId, 'contributions', contribId), {
      circleId: params.circleId,
      authorId: params.uid,
      authorName: (params.authorName || 'Member').trim().slice(0, 80) || 'Member',
      title: params.title.trim().slice(0, 160),
      message: params.message.trim().slice(0, 5000),
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function deleteLiveCircleContribution(circleId: string, contributionId: string): Promise<void> {
  const path = `liveCircles/${circleId}/contributions/${contributionId}`;
  try {
    await deleteDoc(doc(db, 'liveCircles', circleId, 'contributions', contributionId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function archiveLiveCircle(circleId: string): Promise<void> {
  const path = `liveCircles/${circleId}`;
  try {
    await updateDoc(doc(db, 'liveCircles', circleId), {
      status: 'archived',
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function leaveLiveCircle(circleId: string, uid: string): Promise<void> {
  const path = `liveCircles/${circleId}/members/${uid}`;
  try {
    await deleteDoc(doc(db, 'liveCircles', circleId, 'members', uid));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export function subscribeLiveCircleData(
  circleId: string,
  onMembers: (members: LiveCircleMemberRecord[]) => void,
  onContributions: (contributions: LiveCircleContributionRecord[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const membersPath = `liveCircles/${circleId}/members`;
  const contribPath = `liveCircles/${circleId}/contributions`;

  const unsubMembers = onSnapshot(
    collection(db, 'liveCircles', circleId, 'members'),
    snap => {
      onMembers(
        snap.docs.map(d => {
          const data = d.data();
          return {
            uid: String(data.uid || d.id),
            circleId: String(data.circleId || circleId),
            displayName: String(data.displayName || 'Member'),
            role: data.role === 'owner' || data.role === 'viewer' ? data.role : 'contributor',
            joinedAt: timestampToIso(data.joinedAt),
          };
        })
      );
    },
    err => {
      if (onError) onError(err);
      else handleFirestoreError(err, OperationType.LIST, membersPath);
    }
  );

  const unsubContrib = onSnapshot(
    query(collection(db, 'liveCircles', circleId, 'contributions'), orderBy('createdAt', 'desc')),
    snap => {
      onContributions(
        snap.docs.map(d => {
          const data = d.data();
          return {
            id: d.id,
            circleId: String(data.circleId || circleId),
            authorId: String(data.authorId || ''),
            authorName: String(data.authorName || 'Member'),
            title: String(data.title || ''),
            message: String(data.message || ''),
            createdAt: timestampToIso(data.createdAt),
          };
        })
      );
    },
    err => {
      if (onError) onError(err);
      else handleFirestoreError(err, OperationType.LIST, contribPath);
    }
  );

  return () => {
    unsubMembers();
    unsubContrib();
  };
}

// ---------------------------------------------------------------------------
// 3. Hosted Celebrations & Live RSVPs (/hostedCelebrations/{celebrationId})
// ---------------------------------------------------------------------------

export type HostedCelebrationRecord = {
  id: string;
  ownerId: string;
  host: string;
  title: string;
  type: string;
  date: string;
  endDate?: string;
  time?: string;
  location?: string;
  description: string;
  theme: string;
  status: 'planning' | 'ready' | 'completed';
  createdAt: string;
  updatedAt: string;
};

export type HostedRsvpRecord = {
  id: string;
  celebrationId: string;
  respondentUid: string;
  guestName: string;
  status: 'attending' | 'maybe' | 'declined';
  note: string;
  createdAt: string;
  updatedAt: string;
};

export async function publishHostedCelebration(uid: string, celebration: Celebration): Promise<string> {
  const hostedId = celebration.hostedId && /^[a-zA-Z0-9_-]{1,128}$/.test(celebration.hostedId)
    ? celebration.hostedId
    : safeId('rsvp');
  const path = `hostedCelebrations/${hostedId}`;
  const ref = doc(db, 'hostedCelebrations', hostedId);

  const basePayload: Record<string, unknown> = {
    host: (celebration.host || 'Host').trim().slice(0, 100) || 'Host',
    title: celebration.title.trim().slice(0, 160),
    type: (celebration.type || 'Celebration').trim().slice(0, 60) || 'Celebration',
    date: /^\d{4}-\d{2}-\d{2}$/.test(celebration.date) ? celebration.date : new Date().toISOString().slice(0, 10),
    description: (celebration.description || '').trim().slice(0, 3000),
    theme: safeTheme(celebration.theme),
    status: celebration.status === 'completed' ? 'completed' : celebration.status === 'ready' ? 'ready' : 'planning',
    updatedAt: serverTimestamp(),
  };
  if (celebration.endDate && /^\d{4}-\d{2}-\d{2}$/.test(celebration.endDate)) basePayload.endDate = celebration.endDate;
  if (celebration.time) basePayload.time = celebration.time.slice(0, 16);
  if (celebration.location) basePayload.location = celebration.location.slice(0, 200);

  try {
    const existing = await getDoc(ref);
    if (existing.exists()) {
      const existingData = existing.data();
      if (existingData.status === 'completed') return hostedId;
      if (basePayload.status === 'completed') {
        await updateDoc(ref, { status: 'completed', updatedAt: serverTimestamp() });
      } else {
        await updateDoc(ref, basePayload);
      }
    } else {
      await setDoc(ref, {
        ...basePayload,
        ownerId: uid,
        createdAt: serverTimestamp(),
      });
    }
    return hostedId;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

function mapHostedCelebration(id: string, d: Record<string, unknown>): HostedCelebrationRecord {
  return {
    id,
    ownerId: String(d.ownerId || ''),
    host: String(d.host || ''),
    title: String(d.title || ''),
    type: String(d.type || 'Celebration'),
    date: String(d.date || ''),
    endDate: typeof d.endDate === 'string' ? d.endDate : undefined,
    time: typeof d.time === 'string' ? d.time : undefined,
    location: typeof d.location === 'string' ? d.location : undefined,
    description: String(d.description || ''),
    theme: String(d.theme || 'evergreen'),
    status: d.status === 'completed' ? 'completed' : d.status === 'ready' ? 'ready' : 'planning',
    createdAt: timestampToIso(d.createdAt),
    updatedAt: timestampToIso(d.updatedAt),
  };
}

export async function getHostedCelebration(celebrationId: string): Promise<HostedCelebrationRecord | null> {
  const path = `hostedCelebrations/${celebrationId}`;
  try {
    const snap = await getDoc(doc(db, 'hostedCelebrations', celebrationId));
    if (!snap.exists()) return null;
    return mapHostedCelebration(snap.id, snap.data() as Record<string, unknown>);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export function subscribeHostedCelebration(
  celebrationId: string,
  onUpdate: (record: HostedCelebrationRecord | null) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const path = `hostedCelebrations/${celebrationId}`;
  return onSnapshot(
    doc(db, 'hostedCelebrations', celebrationId),
    snap => {
      if (!snap.exists()) {
        onUpdate(null);
        return;
      }
      onUpdate(mapHostedCelebration(snap.id, snap.data() as Record<string, unknown>));
    },
    error => {
      if (onError) onError(error);
      else handleFirestoreError(error, OperationType.GET, path);
    }
  );
}

export async function getMyHostedRsvp(celebrationId: string, uid: string): Promise<HostedRsvpRecord | null> {
  const path = `hostedCelebrations/${celebrationId}/rsvps/${uid}`;
  try {
    const snap = await getDoc(doc(db, 'hostedCelebrations', celebrationId, 'rsvps', uid));
    if (!snap.exists()) return null;
    const d = snap.data();
    return {
      id: snap.id,
      celebrationId: String(d.celebrationId || celebrationId),
      respondentUid: String(d.respondentUid || uid),
      guestName: String(d.guestName || ''),
      status: d.status === 'maybe' || d.status === 'declined' ? d.status : 'attending',
      note: String(d.note || ''),
      createdAt: timestampToIso(d.createdAt),
      updatedAt: timestampToIso(d.updatedAt),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function submitHostedRsvp(params: {
  celebrationId: string;
  uid: string;
  guestName: string;
  status: 'attending' | 'maybe' | 'declined';
  note: string;
}): Promise<void> {
  const path = `hostedCelebrations/${params.celebrationId}/rsvps/${params.uid}`;
  const ref = doc(db, 'hostedCelebrations', params.celebrationId, 'rsvps', params.uid);
  const cleanName = params.guestName.trim().slice(0, 100);
  const cleanNote = params.note.trim().slice(0, 500);

  try {
    const existing = await getDoc(ref);
    if (existing.exists()) {
      await updateDoc(ref, {
        guestName: cleanName,
        status: params.status,
        note: cleanNote,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        celebrationId: params.celebrationId,
        respondentUid: params.uid,
        guestName: cleanName,
        status: params.status,
        note: cleanNote,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export function subscribeHostedRsvps(
  celebrationId: string,
  onRsvps: (rsvps: HostedRsvpRecord[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const path = `hostedCelebrations/${celebrationId}/rsvps`;
  return onSnapshot(
    collection(db, 'hostedCelebrations', celebrationId, 'rsvps'),
    snap => {
      onRsvps(
        snap.docs.map(d => {
          const data = d.data();
          return {
            id: d.id,
            celebrationId: String(data.celebrationId || celebrationId),
            respondentUid: String(data.respondentUid || d.id),
            guestName: String(data.guestName || 'Guest'),
            status: data.status === 'maybe' || data.status === 'declined' ? data.status : 'attending',
            note: String(data.note || ''),
            createdAt: timestampToIso(data.createdAt),
            updatedAt: timestampToIso(data.updatedAt),
          };
        })
      );
    },
    err => {
      if (onError) onError(err);
      else handleFirestoreError(err, OperationType.LIST, path);
    }
  );
}
