import type { Workspace } from '../data/seed';
import { sanitizeCustomTemplates } from './wrapped/customTemplates';

const DB_NAME = 'ayou-workspace';
const STORE = 'documents';
const KEY = 'workspace-v1';
const DB_VERSION = 2;

type PlainRecord = Record<string, unknown>;

let sharedDbPromise: Promise<IDBDatabase> | null = null;

function openDatabase(): Promise<IDBDatabase> {
  if (sharedDbPromise) return sharedDbPromise;
  sharedDbPromise = new Promise<IDBDatabase>((resolve, reject) => {
    if (typeof window === 'undefined' || !('indexedDB' in window)) {
      sharedDbPromise = null;
      reject(new Error('IndexedDB is unavailable in this browser.'));
      return;
    }
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE, { keyPath: 'key' });
    };
    request.onsuccess = () => {
      const db = request.result;
      db.onclose = () => { sharedDbPromise = null; };
      db.onversionchange = () => {
        try { db.close(); } catch { /* ignore */ }
        sharedDbPromise = null;
      };
      resolve(db);
    };
    request.onerror = () => {
      sharedDbPromise = null;
      reject(request.error || new Error('Could not open the local database.'));
    };
    request.onblocked = () => {
      sharedDbPromise = null;
      reject(new Error('The local database is being upgraded in another tab. Close other A Year of Us tabs and retry.'));
    };
  });
  return sharedDbPromise;
}

function validDateTime(value: unknown, fallback: string): string {
  return typeof value === 'string' && /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value) ? value : fallback;
}

function records(value: unknown): PlainRecord[] {
  return Array.isArray(value) ? value.filter((item): item is PlainRecord => Boolean(item) && typeof item === 'object' && !Array.isArray(item)) : [];
}

function strings(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string').slice(0, 500) : [];
}

function text(value: unknown, fallback = ''): string {
  return typeof value === 'string' ? value : fallback;
}

export function migrateWorkspace(value: unknown): Workspace | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const incoming = value as Partial<Workspace>;
  const required = ['people', 'experiences', 'memories', 'occasions', 'circles', 'letters', 'inbox', 'campaigns', 'templates'] as const;
  if (!required.every(key => Array.isArray(incoming[key]))) return null;

  const settings = incoming.notificationSettings;
  const lastDelivered = settings?.lastDelivered && typeof settings.lastDelivered === 'object' && !Array.isArray(settings.lastDelivered)
    ? settings.lastDelivered : {};

  // Add fields introduced by later releases without dropping legacy records.
  // New collection records are normalised before React screens consume them so
  // a partial/older export cannot crash a module on fields such as guests.length.
  const memories = records(incoming.memories).map(item => ({
    ...item,
    people: strings(item.people),
    mediaIds: strings(item.mediaIds),
    tags: strings(item.tags),
  }));
  const albums = records(incoming.albums).map(item => ({ ...item, memoryIds: strings(item.memoryIds), name: text(item.name, 'Untitled album') }));
  const folders = records(incoming.folders).map(item => ({ ...item, name: text(item.name, 'Untitled folder') }));
  const mediaAssets = records(incoming.mediaAssets).map(item => ({
    ...item,
    name: text(item.name, 'Attachment'),
    tags: strings(item.tags),
    people: strings(item.people),
  }));
  const celebrations = records(incoming.celebrations).map(item => ({
    ...item,
    title: text(item.title, 'Untitled celebration'),
    guests: records(item.guests).map(guest => ({
      ...guest,
      id: text(guest.id, `guest-${crypto.randomUUID()}`),
      name: text(guest.name, 'Guest'),
      status: ['pending', 'attending', 'declined', 'maybe'].includes(text(guest.status)) ? guest.status : 'pending',
    })),
    guestbook: records(item.guestbook).map(entry => ({
      ...entry,
      id: text(entry.id, `entry-${crypto.randomUUID()}`),
      author: text(entry.author, 'Guest'),
      message: text(entry.message),
    })),
    checklist: records(item.checklist).map(task => ({
      id: text(task.id, `task-${crypto.randomUUID()}`),
      text: text(task.text),
      done: Boolean(task.done),
    })).filter(task => task.text.trim().length > 0),
  }));
  const journalEntries = records(incoming.journalEntries).map(item => ({
    ...item,
    title: text(item.title, 'Untitled entry'),
    content: text(item.content),
    tags: strings(item.tags),
    attachmentIds: strings(item.attachmentIds),
  }));
  const wrappedProjects = records(incoming.wrappedProjects).map(item => ({
    ...item,
    id: text(item.id, `wrapped-${crypto.randomUUID()}`),
    year: Number.isInteger(item.year) && Number(item.year) >= 1900 && Number(item.year) <= 2200 ? Number(item.year) : new Date().getFullYear(),
    title: text(item.title, 'My year in review').slice(0, 180),
    ownerName: text(item.ownerName).slice(0, 100),
    recipient: text(item.recipient).slice(0, 120),
    experienceType: ['personal', 'creator', 'family', 'friends', 'relationship', 'appreciation', 'community'].includes(text(item.experienceType)) ? item.experienceType : 'personal',
    templateId: text(item.templateId, 'my-year-in-chapters').slice(0, 100),
    outputFormat: ['vertical', 'cinematic', 'square', 'print'].includes(text(item.outputFormat)) ? item.outputFormat : 'vertical',
    theme: ['midnight', 'warm', 'celebration'].includes(text(item.theme)) ? item.theme : 'midnight',
    intro: text(item.intro).slice(0, 2000),
    highlights: text(item.highlights).slice(0, 6000),
    achievements: text(item.achievements).slice(0, 4000),
    lessons: text(item.lessons).slice(0, 4000),
    gratitude: text(item.gratitude).slice(0, 4000),
    wishes: text(item.wishes).slice(0, 3000),
    people: strings(item.people),
    mediaIds: strings(item.mediaIds),
    status: item.status === 'published' ? 'published' : 'draft',
    archived: Boolean(item.archived),
    editorMode: ['guided', 'advanced', 'pro-timeline'].includes(text(item.editorMode)) ? item.editorMode : undefined,
    createdAt: text(item.createdAt, new Date().toISOString()),
    updatedAt: text(item.updatedAt, new Date().toISOString()),
  }));
  const designs = records(incoming.designs).map(item => ({
    ...item,
    title: text(item.title, 'Untitled design'),
    accent: /^#[\da-f]{6}$/i.test(text(item.accent)) ? item.accent : '#b79d6c',
    photoFit: item.photoFit === 'contain' ? 'contain' : 'cover',
  }));
  const sharedSpaces = records(incoming.sharedSpaces).map(item => ({
    ...item,
    members: records(item.members).map(member => ({ ...member, id: text(member.id), name: text(member.name, 'Member') })),
    contributions: records(item.contributions).map(contribution => ({ ...contribution, id: text(contribution.id), author: text(contribution.author, 'Member'), title: text(contribution.title), message: text(contribution.message) })),
  }));
  const campaigns = records(incoming.campaigns).map(item => ({
    ...item,
    recipientsList: records(item.recipientsList).map(recipient => ({ ...recipient, id: text(recipient.id), name: text(recipient.name), email: text(recipient.email), group: text(recipient.group), approved: Boolean(recipient.approved) })),
  }));
  const letters = records(incoming.letters).map(item => ({
    ...item,
    attachmentIds: strings(item.attachmentIds),
    sealedUntilDate: Boolean(item.sealedUntilDate),
  }));
  const rawLeadDays = Array.isArray(settings?.leadDays)
    ? settings.leadDays.filter((n): n is number => typeof n === 'number' && Number.isInteger(n) && n >= 0 && n <= 60)
    : [7, 1, 0];

  const appreciationCampaigns = records(incoming.appreciationCampaigns).map(item => ({
    ...item,
    id: text(item.id, `acamp-${crypto.randomUUID()}`),
    name: text(item.name, 'Untitled appreciation campaign').slice(0, 140),
    occasion: text(item.occasion, 'Year-End Gratitude').slice(0, 80),
    year: Number.isInteger(item.year) ? Number(item.year) : new Date().getFullYear(),
    ownerName: text(item.ownerName).slice(0, 100),
    description: text(item.description).slice(0, 600),
    defaultTemplateId: text(item.defaultTemplateId, 'you-made-a-difference').slice(0, 100),
    defaultTheme: ['midnight', 'warm', 'celebration'].includes(text(item.defaultTheme)) ? item.defaultTheme : 'warm',
    status: item.status === 'archived' ? 'archived' : 'active',
    recipients: records(item.recipients).map(r => ({
      ...r,
      id: text(r.id, `recip-${crypto.randomUUID()}`),
      name: text(r.name, 'Recipient').slice(0, 120),
      relationship: text(r.relationship, 'Friend').slice(0, 80),
      category: text(r.category, 'Friends').slice(0, 60),
      openingLine: text(r.openingLine).slice(0, 500),
      message: text(r.message).slice(0, 5000),
      wishes: text(r.wishes).slice(0, 1500),
      signature: text(r.signature).slice(0, 160),
      templateId: text(r.templateId, 'you-made-a-difference').slice(0, 100),
      theme: ['midnight', 'warm', 'celebration'].includes(text(r.theme)) ? r.theme : 'warm',
      mediaIds: strings(r.mediaIds),
      status: ['draft', 'ready', 'published', 'shared', 'archived'].includes(text(r.status)) ? r.status : 'draft',
      updatedAt: text(r.updatedAt, new Date().toISOString()),
    })),
    createdAt: text(item.createdAt, new Date().toISOString()),
    updatedAt: text(item.updatedAt, new Date().toISOString()),
  }));

  const hostedLinks = records(incoming.hostedLinks).map(item => ({
    ...item,
    shareId: text(item.shareId),
    ownerToken: text(item.ownerToken),
    title: text(item.title, 'Shared experience').slice(0, 180),
    sourceKind: ['wrapped', 'campaign-recipient', 'experience'].includes(text(item.sourceKind)) ? item.sourceKind : 'wrapped',
    sourceId: text(item.sourceId),
    storageMode: item.storageMode === 'registered-cloud' ? 'registered-cloud' : 'guest-cloud',
    status: ['draft', 'published', 'active', 'password-protected', 'expired', 'revoked', 'deleted'].includes(text(item.status)) ? item.status : 'active',
    passwordProtected: Boolean(item.passwordProtected),
    version: Number.isInteger(item.version) ? Number(item.version) : 1,
    createdAt: text(item.createdAt, new Date().toISOString()),
    updatedAt: text(item.updatedAt, new Date().toISOString()),
    mediaCount: Number.isInteger(item.mediaCount) ? Number(item.mediaCount) : 0,
  })).filter(item => Boolean(item.shareId));

  const syncConflicts = records(incoming.syncConflicts);

  const rawSound = incoming.soundStudio && typeof incoming.soundStudio === 'object' && !Array.isArray(incoming.soundStudio)
    ? (incoming.soundStudio as unknown as PlainRecord)
    : null;
  const validAudioSources = ['licensed-catalogue', 'original-sound', 'user-local', 'youtube-discovery', 'public-chart-discovery', 'ai-imported', 'extracted-local', 'acquired-open-licence'];
  const soundStudio = rawSound
    ? {
        favouriteIds: strings(rawSound.favouriteIds),
        collections: records(rawSound.collections).map(col => ({
          id: text(col.id, `col-${crypto.randomUUID().slice(0, 8)}`),
          name: text(col.name, 'Untitled Collection').slice(0, 80),
          description: text(col.description).slice(0, 240),
          itemIds: strings(col.itemIds),
          isDefault: Boolean(col.isDefault),
          createdAt: text(col.createdAt, new Date().toISOString()),
          updatedAt: text(col.updatedAt, new Date().toISOString()),
        })),
        userAudioAssets: records(rawSound.userAudioAssets).map(asset => ({
          ...(asset as Record<string, unknown>),
          id: text(asset.id, `uaudio-${crypto.randomUUID().slice(0, 8)}`),
          mediaBlobId: text(asset.mediaBlobId),
          title: text(asset.title, 'Imported Audio').slice(0, 140),
          artist: text(asset.artist, 'Personal Recording').slice(0, 100),
          fileName: text(asset.fileName, 'audio.mp3').slice(0, 180),
          mimeType: text(asset.mimeType, 'audio/mpeg'),
          sizeBytes: typeof asset.sizeBytes === 'number' && Number.isFinite(asset.sizeBytes) ? asset.sizeBytes : 0,
          durationSec: typeof asset.durationSec === 'number' && Number.isFinite(asset.durationSec) ? asset.durationSec : 0,
          createdAt: text(asset.createdAt, new Date().toISOString()),
          source: (validAudioSources.includes(text(asset.source)) ? text(asset.source) : 'user-local') as 'user-local',
          privateLocalOnly: asset.privateLocalOnly !== false,
          userRightsConfirmed: Boolean(asset.userRightsConfirmed),
        })) as Workspace['soundStudio'] extends infer S ? (S extends { userAudioAssets: infer U } ? U : never) : never,
        recentPreviewVideoIds: strings(rawSound.recentPreviewVideoIds).slice(0, 20),
        preferredRegion: typeof rawSound.preferredRegion === 'string' && /^[A-Z]{2}$/.test(rawSound.preferredRegion)
          ? rawSound.preferredRegion
          : 'NG',
        ...(Array.isArray(rawSound.rightsAuditLog) ? { rightsAuditLog: rawSound.rightsAuditLog.slice(0, 120) as NonNullable<Workspace['soundStudio']>['rightsAuditLog'] } : {}),
        ...(rawSound.onboarding && typeof rawSound.onboarding === 'object' && !Array.isArray(rawSound.onboarding)
          ? { onboarding: rawSound.onboarding as NonNullable<Workspace['soundStudio']>['onboarding'] }
          : {}),
      }
    : undefined;

  const customWrappedTemplates = sanitizeCustomTemplates(incoming.customWrappedTemplates);

  return {
    ...(incoming as Workspace),
    people: incoming.people as Workspace['people'],
    experiences: incoming.experiences as Workspace['experiences'],
    memories: memories as Workspace['memories'],
    occasions: incoming.occasions as Workspace['occasions'],
    circles: incoming.circles as Workspace['circles'],
    letters: letters as Workspace['letters'],
    inbox: incoming.inbox as Workspace['inbox'],
    campaigns: campaigns as Workspace['campaigns'],
    templates: incoming.templates as Workspace['templates'],
    sharedSpaces: sharedSpaces as Workspace['sharedSpaces'],
    albums: albums as Workspace['albums'],
    folders: folders as Workspace['folders'],
    mediaAssets: mediaAssets as Workspace['mediaAssets'],
    celebrations: celebrations as Workspace['celebrations'],
    journalEntries: journalEntries as Workspace['journalEntries'],
    designs: designs as Workspace['designs'],
    wrappedProjects: wrappedProjects as Workspace['wrappedProjects'],
    customWrappedTemplates,
    appreciationCampaigns: appreciationCampaigns as Workspace['appreciationCampaigns'],
    hostedLinks: hostedLinks as Workspace['hostedLinks'],
    syncConflicts: syncConflicts as Workspace['syncConflicts'],
    soundStudio,
    notificationSettings: {
      enabled: Boolean(settings?.enabled),
      time: validDateTime(settings?.time, '09:00'),
      lastDelivered,
      leadDays: rawLeadDays.length ? Array.from(new Set(rawLeadDays)).sort((a, b) => b - a) : [0],
    },
    workspaceName: typeof incoming.workspaceName === 'string' && incoming.workspaceName.trim() ? incoming.workspaceName : 'My Year of Us',
    ownerDisplayName: typeof incoming.ownerDisplayName === 'string' ? incoming.ownerDisplayName : '',
    liveCircleIds: strings(incoming.liveCircleIds),
    demoMode: Boolean(incoming.demoMode),
  };
}

export async function loadWorkspace(): Promise<Workspace | null> {
  if (!('indexedDB' in window)) {
    try {
      const raw = localStorage.getItem(KEY);
      if (!raw) return null;
      const migrated = migrateWorkspace(JSON.parse(raw));
      if (!migrated) throw new Error('The saved workspace has an unsupported format. Export or restore a compatible backup.');
      return migrated;
    } catch (error) {
      if (error instanceof SyntaxError) throw new Error('The fallback workspace data is damaged. Do not clear browser storage; recover from a backup.');
      throw error;
    }
  }

  const db = await openDatabase();
  return await new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readonly');
    const request = tx.objectStore(STORE).get(KEY);
    let result: Workspace | null = null;
    request.onsuccess = () => {
      const raw = request.result?.value ?? null;
      if (raw === null) {
        result = null;
        return;
      }
      const migrated = migrateWorkspace(raw);
      if (!migrated) {
        reject(new Error('The saved workspace could not be validated. Your data has not been overwritten. Restore from a backup or contact support.'));
        return;
      }
      result = migrated;
    };
    request.onerror = () => reject(request.error || new Error('Could not read the saved workspace.'));
    tx.oncomplete = () => resolve(result);
    tx.onerror = () => reject(tx.error || new Error('The workspace read transaction failed.'));
    tx.onabort = () => reject(tx.error || new Error('The workspace read was interrupted.'));
  });
}

export async function saveWorkspace(value: Workspace): Promise<void> {
  if (!('indexedDB' in window)) {
    try {
      const serialised = JSON.stringify(value);
      if (serialised.length > 4_000_000) throw new Error('This browser only supports a small localStorage fallback. Use a browser with IndexedDB for larger workspaces and media.');
      localStorage.setItem(KEY, serialised);
      return;
    } catch (error) {
      if (error instanceof DOMException && ['QuotaExceededError', 'SecurityError'].includes(error.name)) throw new Error('The browser local-storage fallback is unavailable or full. Your existing records were not intentionally cleared. Export your data from a supported browser.');
      throw error;
    }
  }
  const db = await openDatabase();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite');
    tx.objectStore(STORE).put({ key: KEY, value });
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error('Could not save the workspace.'));
    tx.onabort = () => reject(tx.error || new Error('Workspace saving was interrupted.'));
  });
}

export async function eraseWorkspace(): Promise<void> {
  if (!('indexedDB' in window)) { localStorage.removeItem(KEY); return; }
  const db = await openDatabase();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite');
    tx.objectStore(STORE).delete(KEY);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error('Could not erase the workspace.'));
    tx.onabort = () => reject(tx.error || new Error('Workspace deletion was interrupted.'));
  });
}

export async function requestPersistentStorage(): Promise<boolean> {
  try {
    if (navigator.storage?.persist) return await navigator.storage.persist();
  } catch { return false; }
  return false;
}
