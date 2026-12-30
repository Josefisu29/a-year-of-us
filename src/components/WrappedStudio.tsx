import { Suspense, lazy, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import {
  ArrowLeft, ArrowRight, BarChart3, BookOpen, Check, CheckCircle2, ChevronLeft, ChevronRight,
  Clapperboard, Cloud, Copy, Download, Eye, FileImage, Film, Globe, Heart, Image as ImageIcon,
  Layers, Link2, LockKeyhole, Plus, QrCode, RotateCcw, Save, Scissors, Share2, Sliders, Smartphone, Sparkles, Square,
  Trash2, Upload, Users, Video, Volume2, X
} from 'lucide-react';
import type {
  CustomWrappedTemplate, HostedLinkEntry, MediaAsset, Person, StorageMode, SyncConflictEntry, WrappedEditorMode, WrappedProject, WrappedScene
} from '../data/seed';
import type { AudioAsset, PendingSoundtrackApply, SoundStudioState } from '../types/soundStudio';
import {
  WRAPPED_COLLECTIONS,
  WRAPPED_TEMPLATES,
  customToWrappedTemplate,
  getTemplateCreativeProfile,
  getTypographyPairing,
  getWrappedPalette,
  getWrappedTemplate,
  type WrappedTemplate,
} from '../data/wrappedTemplates';
import { resolveEffectiveDesign } from '../lib/wrapped/customTemplates';
import { saveMediaBlob, getMediaBlob, readFileAsDataUrl, stripJpegMetadata, hasExpectedMediaSignature } from '../lib/mediaStore';
import {
  clearDraftRecoverySnapshot,
  generateThumbnailProxy,
  loadDraftRecoverySnapshot,
  saveDraftRecoverySnapshot,
  saveThumbnailProxy,
} from '../lib/mediaPipeline';

type DraftRecoveryMeta = {
  projectId: string;
  title: string;
  savedAt: string;
  editorMode: WrappedEditorMode;
  sceneCount: number;
};

const DRAFT_RECOVERY_KEY = 'latest';
import { buildFragmentLink, type PublicWrappedPayload } from '../lib/sharing';
import { copyTextSafely } from '../lib/shareEngine';
import { printHtmlDocument } from '../lib/printHtml';
import { buildDefaultScenes, getSceneMediaIds } from '../lib/sceneHistory';
import { deriveProjectSyncState, formatSyncStateLabel } from '../lib/storageProvider';
import { buildHostedLinkUrl, publishHostedExperience } from '../lib/hostedLinksClient';
import { getLicensedTrackById } from '../lib/sound/licensedAudioService';
import { clampSoundtrackPatch, createSoundtrackFromLicensedTrack, createSoundtrackFromUserAudio } from '../lib/sound/soundtrackEditorService';
import { trackUsageEvent } from '../lib/usageTracker';
import { MediaPreview } from './MediaPreview';
import StorySoundtrackPanel from './StorySoundtrackPanel';
import WrappedStoryPlayer from './WrappedStoryPlayer';
import { ErrorBoundary } from './ErrorBoundary';
import AiStoryAssistant from './AiStoryAssistant';
import QrCodeModal from './QrCodeModal';
import HostedLinksManager from './HostedLinksManager';
import CloudMediaSyncPanel from './CloudMediaSyncPanel';

const SceneEditorWorkspace = lazy(() => import('./SceneEditorWorkspace'));
const VideoEditorStudio = lazy(() => import('./VideoEditorStudio'));
const Mp4ExportPanel = lazy(() => import('./Mp4ExportPanel'));
const DesignStudioPanel = lazy(() => import('./DesignStudioPanel'));
const ProTimelineWorkspace = lazy(() => import('./ProTimelineWorkspace'));
const MobileEditorWorkspace = lazy(() => import('./MobileEditorWorkspace'));

const EditorChunkFallback = () => (
  <div className="loading-state" role="status" aria-live="polite">
    <div className="loader-orbit" />
    <p>Loading studio workspace…</p>
  </div>
);

type Props = {
  projects: WrappedProject[];
  mediaAssets: MediaAsset[];
  people: Person[];
  ownerName: string;
  isRegistered: boolean;
  ownerId?: string;
  cloudSyncEnabled: boolean;
  cloudMediaSecret?: string;
  hostedLinks?: HostedLinkEntry[];
  syncConflicts?: SyncConflictEntry[];
  soundStudio?: SoundStudioState;
  customWrappedTemplates?: CustomWrappedTemplate[];
  pendingSoundtrack?: PendingSoundtrackApply | null;
  onConsumePendingSoundtrack?: () => void;
  onOpenSoundStudio?: () => void;
  initialProjectId?: string;
  initialEditorMode?: WrappedEditorMode;
  onConsumeInitialProject?: () => void;
  onProjectsChange: (projects: WrappedProject[]) => void;
  onMediaChange: (assets: MediaAsset[]) => void;
  onCustomTemplatesChange?: (templates: CustomWrappedTemplate[]) => void;
  onVoiceOverSaved?: (asset: AudioAsset) => void;
  onHostedLinksChange?: (links: HostedLinkEntry[]) => void;
  onConflictsChange?: (conflicts: SyncConflictEntry[]) => void;
  onEnsureCloudSecret?: (secret: string) => void;
  notify: (message: string) => void;
};

type EditorTab = 'story' | 'media' | 'people' | 'scenes' | 'video' | 'design' | 'export' | 'share';
type View = 'library' | 'templates' | 'editor' | 'preview';
type Slide = { kind: string; title: string; body: string; mediaId?: string };

const EXPERIENCE_TYPES: { id: WrappedProject['experienceType']; label: string; description: string }[] = [
  { id: 'personal', label: 'My year', description: 'Your moments, milestones and reflections.' },
  { id: 'creator', label: 'Creator year', description: 'Projects, creative work and highlights.' },
  { id: 'family', label: 'Family', description: 'A year of shared family memories.' },
  { id: 'friends', label: 'Friends', description: 'The people who made the year brighter.' },
  { id: 'relationship', label: 'Our story', description: 'A shared story for two.' },
  { id: 'appreciation', label: 'Appreciation', description: 'A thank-you experience for someone special.' },
  { id: 'community', label: 'Community', description: 'A year shaped by a group of people.' },
];

const uid = () => `wrapped-${crypto.randomUUID()}`;
const nowIso = () => new Date().toISOString();
const clean = (value: string, max = 4000) => value.trim().slice(0, max);
const escapeHtml = (value: string) => value.replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char] || char));
const downloadBlob = (name: string, blob: Blob) => {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = name;
  anchor.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 2500);
};

function makeProject(template: WrappedTemplate, ownerName: string, type: WrappedProject['experienceType'] = 'personal'): WrappedProject {
  const date = nowIso();
  const isCustom = Boolean(template.id.startsWith('custom-tpl-'));
  return {
    id: uid(), year: 2026, title: type === 'appreciation' ? 'A little thank you for you' : 'My 2026, in stories',
    ownerName: ownerName.slice(0, 100), recipient: '', experienceType: type, templateId: template.id,
    ...(isCustom ? { customTemplateId: template.id } : {}),
    outputFormat: template.format,
    theme: template.storyStyle === 'celebration' ? 'celebration' : (template.id === 'the-year-in-frames' || template.id === 'our-family-album' || template.id === 'a-thousand-thank-yous' || template.id === 'a-letter-to-my-people' ? 'warm' : 'midnight'),
    design: template.design ? { ...template.design } : undefined,
    intro: 'Before the year ends, let’s remember the moments and people that made it matter.',
    highlights: '', achievements: '', lessons: '', gratitude: '', wishes: 'Here’s to a new year filled with good people, meaningful moments and fresh possibilities.',
    people: [], mediaIds: [], status: 'draft', storageMode: 'local-only', syncState: 'local-only', createdAt: date, updatedAt: date,
  };
}

function buildSlides(project: WrappedProject, assets: MediaAsset[] = [], includeStats = true): Slide[] {
  if (project.scenes && project.scenes.length > 0) {
    const visible = project.scenes.filter(s => !s.hidden);
    if (visible.length > 0) {
      return visible.map(s => ({
        kind: s.label || s.kind,
        title: s.title,
        body: s.body,
        mediaId: s.mediaId,
      }));
    }
  }
  const template = getWrappedTemplate(project.templateId);
  const slides: Slide[] = [{ kind: 'Opening', title: project.title || `${project.year}, in stories`, body: project.intro || 'The people. The moments. The memories.' }];
  const orderedAssets = project.mediaIds.map(id => assets.find(asset => asset.id === id)).filter((asset): asset is MediaAsset => Boolean(asset));
  const mediaSlides = orderedAssets.map((asset, index) => ({
    kind: asset.kind === 'video' ? 'A year in motion' : 'A moment to keep',
    title: project.videoEdits?.[asset.id]?.caption || asset.caption || `${asset.kind === 'video' ? 'Moving memory' : 'Memory'} · ${index + 1}`,
    body: asset.name,
    mediaId: asset.id,
  }));
  const statsSlide: Slide | null = includeStats ? {
    kind: 'Your year, in numbers', title: 'A collection of moments',
    body: `${orderedAssets.filter(asset => asset.kind === 'image').length} photographs selected · ${orderedAssets.filter(asset => asset.kind === 'video').length} videos selected · ${project.people.length} people named · ${orderedAssets.length} memories included.`,
  } : null;
  const highlightsSlide = project.highlights.trim() ? { kind: 'Highlights', title: 'The moments that stayed', body: project.highlights } : null;
  const milestoneSlide = project.achievements.trim() ? { kind: 'Milestones', title: 'Things worth celebrating', body: project.achievements } : null;
  const lessonSlide = project.lessons.trim() ? { kind: 'Reflection', title: 'What this year taught me', body: project.lessons } : null;
  const peopleSlide = project.people.length ? { kind: 'People', title: 'The people who made it ours', body: project.people.join(' · ') } : null;
  const gratitudeSlide = project.gratitude.trim() ? { kind: 'Appreciation', title: 'A thank you from the heart', body: project.gratitude } : null;
  const wishesSlide = project.wishes.trim() ? { kind: 'Next chapter', title: 'Here’s to what comes next', body: project.wishes } : null;
  const content = [highlightsSlide, milestoneSlide, lessonSlide, peopleSlide, gratitudeSlide, wishesSlide].filter((slide): slide is Slide => Boolean(slide));

  const append = (...items: (Slide | null)[]) => slides.push(...items.filter((slide): slide is Slide => Boolean(slide)));
  switch (template.storyStyle) {
    case 'stats': append(statsSlide, ...mediaSlides, ...content); break;
    case 'video': case 'vertical': append(
      ...mediaSlides.filter(slide => orderedAssets.find(asset => asset.id === slide.mediaId)?.kind === 'video'),
      ...content,
      ...mediaSlides.filter(slide => orderedAssets.find(asset => asset.id === slide.mediaId)?.kind !== 'video'),
    ); break;
    case 'chapters': append(highlightsSlide, ...mediaSlides, milestoneSlide, lessonSlide, peopleSlide, gratitudeSlide, wishesSlide); break;
    case 'creator': append(statsSlide, ...mediaSlides.filter(slide => orderedAssets.find(asset => asset.id === slide.mediaId)?.kind === 'video'), milestoneSlide, highlightsSlide, lessonSlide, ...mediaSlides.filter(slide => orderedAssets.find(asset => asset.id === slide.mediaId)?.kind !== 'video'), wishesSlide); break;
    case 'mixed': append(...mediaSlides, highlightsSlide, milestoneSlide, peopleSlide, lessonSlide, gratitudeSlide, wishesSlide); break;
    case 'milestone': append(milestoneSlide, ...mediaSlides, highlightsSlide, lessonSlide, gratitudeSlide, wishesSlide); break;
    case 'friendship': append(peopleSlide, ...mediaSlides, highlightsSlide, gratitudeSlide, lessonSlide, wishesSlide); break;
    case 'relationship': append(...mediaSlides, highlightsSlide, peopleSlide, gratitudeSlide, wishesSlide); break;
    case 'people': append(peopleSlide, ...mediaSlides, highlightsSlide, gratitudeSlide, wishesSlide); break;
    case 'editorial': case 'family': append(...mediaSlides, highlightsSlide, peopleSlide, gratitudeSlide, milestoneSlide, wishesSlide); break;
    case 'letter': append(peopleSlide, gratitudeSlide, ...mediaSlides, lessonSlide, wishesSlide); break;
    case 'wall': case 'gratitude': case 'dedication': append(peopleSlide, gratitudeSlide, ...mediaSlides, wishesSlide); break;
    case 'future': append(lessonSlide, milestoneSlide, wishesSlide, ...mediaSlides, gratitudeSlide); break;
    case 'celebration': append(statsSlide, ...mediaSlides, highlightsSlide, peopleSlide, gratitudeSlide, wishesSlide); break;
    default: append(...mediaSlides, ...content); break;
  }
  slides.push({ kind: 'Closing', title: 'Thank you for being part of my year.', body: `${project.ownerName || 'With gratitude'} · A Year of Us · ${project.year} → ${project.year + 1}` });
  return slides;
}

function templateIcon(style: WrappedTemplate['storyStyle']) {
  switch (style) {
    case 'stats': case 'milestone': return <BarChart3 size={19} />;
    case 'video': case 'vertical': return <Film size={19} />;
    case 'creator': return <Clapperboard size={19} />;
    case 'family': case 'friendship': case 'relationship': case 'people': return <Users size={19} />;
    case 'gratitude': case 'letter': case 'dedication': case 'wall': return <Heart size={19} />;
    case 'celebration': return <Sparkles size={19} />;
    case 'future': return <ArrowRight size={19} />;
    default: return <BookOpen size={19} />;
  }
}

export default function WrappedStudio({
  projects, mediaAssets, people, ownerName, isRegistered, ownerId = '',
  cloudSyncEnabled, cloudMediaSecret, hostedLinks = [], syncConflicts = [],
  soundStudio, customWrappedTemplates = [], pendingSoundtrack, onConsumePendingSoundtrack, onOpenSoundStudio,
  initialProjectId, initialEditorMode, onConsumeInitialProject,
  onProjectsChange, onMediaChange, onCustomTemplatesChange, onVoiceOverSaved,
  onHostedLinksChange, onConflictsChange, onEnsureCloudSecret, notify
}: Props) {
  const [view, setView] = useState<View>('library');
  const [tab, setTab] = useState<EditorTab>('story');
  const [editorMode, setEditorMode] = useState<WrappedEditorMode>('guided');
  const [isMobileViewport, setIsMobileViewport] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth < 768 : false
  );
  const [forceDesktopEditor, setForceDesktopEditor] = useState(false);
  const [activeProject, setActiveProject] = useState<WrappedProject | null>(null);
  const [unsavedDirty, setUnsavedDirty] = useState(false);
  const [showExitConfirm, setShowExitConfirm] = useState(false);
  const [recoverableDraft, setRecoverableDraft] = useState<DraftRecoveryMeta | null>(
    () => loadDraftRecoverySnapshot<DraftRecoveryMeta>(DRAFT_RECOVERY_KEY)?.snapshot ?? null
  );
  const userAudioAssets = soundStudio?.userAudioAssets || [];
  const preferredRegion = soundStudio?.preferredRegion || 'NG';
  const [collection, setCollection] = useState('All templates');
  const [templateSearch, setTemplateSearch] = useState('');
  const [mediaFocusFilter, setMediaFocusFilter] = useState<'all' | 'photo' | 'video' | 'mixed' | 'text'>('all');
  const [busy, setBusy] = useState(false);
  const [personInput, setPersonInput] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState('');
  const [showAiPanel, setShowAiPanel] = useState(false);
  const [showLibraryCloudPanel, setShowLibraryCloudPanel] = useState(false);

  // Guest / Registered Hosted Sharing state
  const [storageMode, setStorageMode] = useState<StorageMode>(isRegistered ? 'registered-cloud' : 'guest-cloud');
  const [hostRetentionDays, setHostRetentionDays] = useState(14);
  const [hostPassword, setHostPassword] = useState('');
  const [hostConsent, setHostConsent] = useState(false);
  const [hostProgress, setHostProgress] = useState<{ pct: number; label: string } | null>(null);
  const [lastPublishedUrl, setLastPublishedUrl] = useState('');
  const [lastTextLink, setLastTextLink] = useState('');
  const [qrModal, setQrModal] = useState<{ title: string; recipient?: string; url: string } | null>(null);
  const publishAbortRef = useRef<AbortController | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onResize = () => setIsMobileViewport(window.innerWidth < 768);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  // Deep-link from My Projects Hub directly into a project and editor mode
  useEffect(() => {
    if (!initialProjectId) return;
    const target = projects.find(p => p.id === initialProjectId);
    if (target) {
      setActiveProject(target);
      setEditorMode(initialEditorMode || target.editorMode || 'guided');
      setTab(initialEditorMode === 'advanced' ? 'scenes' : 'story');
      setView('editor');
      setUnsavedDirty(false);
      setShowExitConfirm(false);
    }
    onConsumeInitialProject?.();
  }, [initialProjectId, initialEditorMode, projects, onConsumeInitialProject]);

  // Warn browser tab unload if user is actively editing with recent uncommitted changes
  useEffect(() => {
    if (view !== 'editor' || !unsavedDirty) return;
    const handler = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', handler);
    return () => window.removeEventListener('beforeunload', handler);
  }, [view, unsavedDirty]);

  const allTemplates = useMemo<WrappedTemplate[]>(
    () => [...customWrappedTemplates.map(customToWrappedTemplate), ...WRAPPED_TEMPLATES],
    [customWrappedTemplates]
  );
  const activeTemplate = activeProject ? getWrappedTemplate(activeProject.templateId, customWrappedTemplates) : null;
  const visualMediaAssets = useMemo(() => mediaAssets.filter(asset => asset.kind === 'image' || asset.kind === 'video'), [mediaAssets]);
  const selectedAssets = useMemo(() => activeProject ? activeProject.mediaIds.map(id => visualMediaAssets.find(asset => asset.id === id)).filter((asset): asset is MediaAsset => Boolean(asset)) : [], [activeProject, visualMediaAssets]);
  const effectiveScenes: WrappedScene[] = useMemo(() => {
    if (!activeProject) return [];
    return activeProject.scenes && activeProject.scenes.length > 0
      ? activeProject.scenes
      : buildDefaultScenes(activeProject, selectedAssets, customWrappedTemplates);
  }, [activeProject, selectedAssets, customWrappedTemplates]);
  const collections = ['All templates', 'My Templates', ...WRAPPED_COLLECTIONS];
  const visibleTemplates = useMemo(() => {
    const q = templateSearch.trim().toLowerCase();
    return allTemplates.filter(item => {
      const isCustom = item.id.startsWith('custom-tpl-');
      if (collection === 'My Templates' && !isCustom) return false;
      if (collection !== 'All templates' && collection !== 'My Templates' && item.collection !== collection) return false;
      if (mediaFocusFilter !== 'all' && item.mediaFocus !== mediaFocusFilter) return false;
      if (q && !`${item.name} ${item.collection} ${item.description} ${item.badge} ${item.soundtrackMood || ''} ${item.storyStyle}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [allTemplates, collection, mediaFocusFilter, templateSearch]);

  const persistProject = (next: WrappedProject) => {
    const updated = { ...next, updatedAt: nowIso() };
    setActiveProject(updated);
    setUnsavedDirty(true);
    saveDraftRecoverySnapshot<DraftRecoveryMeta>(DRAFT_RECOVERY_KEY, {
      projectId: updated.id,
      title: updated.title || 'Untitled Wrapped',
      savedAt: updated.updatedAt,
      editorMode: updated.editorMode || editorMode,
      sceneCount: updated.scenes?.length || 0,
    });
    onProjectsChange([updated, ...projects.filter(project => project.id !== updated.id)]);
  };

  const handleExitEditor = () => {
    if (unsavedDirty && !showExitConfirm) {
      setShowExitConfirm(true);
      return;
    }
    setShowExitConfirm(false);
    setUnsavedDirty(false);
    clearDraftRecoverySnapshot(DRAFT_RECOVERY_KEY);
    setRecoverableDraft(null);
    setView('library');
  };

  const handleSwitchEditorMode = (nextMode: WrappedEditorMode) => {
    setEditorMode(nextMode);
    if (activeProject) {
      persistProject({ ...activeProject, editorMode: nextMode });
    }
    if (nextMode === 'advanced' && (tab === 'story' || tab === 'people')) {
      setTab('scenes');
    }
  };

  useEffect(() => {
    if (!pendingSoundtrack) return;
    const baseProject = activeProject || projects[0] || makeProject(WRAPPED_TEMPLATES[0], ownerName || '', 'personal');
    try {
      let selection;
      if (pendingSoundtrack.source === 'licensed-catalogue') {
        const track = getLicensedTrackById(pendingSoundtrack.id);
        if (!track) throw new Error('Selected licensed track could not be found.');
        selection = createSoundtrackFromLicensedTrack(track, baseProject.soundtrack);
      } else {
        const asset = userAudioAssets.find(a => a.id === pendingSoundtrack.id);
        if (!asset) throw new Error('Selected personal audio file could not be found.');
        selection = createSoundtrackFromUserAudio(asset, baseProject.soundtrack);
      }
      if (
        pendingSoundtrack.trimStartSec !== undefined ||
        pendingSoundtrack.trimEndSec !== undefined ||
        pendingSoundtrack.startOffsetSec !== undefined ||
        pendingSoundtrack.volume !== undefined ||
        pendingSoundtrack.fadeInSec !== undefined ||
        pendingSoundtrack.fadeOutSec !== undefined
      ) {
        selection = clampSoundtrackPatch(selection, {
          trimStartSec: pendingSoundtrack.trimStartSec ?? selection.trimStartSec,
          trimEndSec: pendingSoundtrack.trimEndSec ?? selection.trimEndSec,
          startOffsetSec: pendingSoundtrack.startOffsetSec ?? selection.startOffsetSec,
          volume: pendingSoundtrack.volume ?? selection.volume,
          fadeInSec: pendingSoundtrack.fadeInSec ?? selection.fadeInSec,
          fadeOutSec: pendingSoundtrack.fadeOutSec ?? selection.fadeOutSec,
        });
      }
      const updated = { ...baseProject, soundtrack: selection, updatedAt: nowIso() };
      setActiveProject(updated);
      setView('editor');
      setTab('video');
      onProjectsChange([updated, ...projects.filter(project => project.id !== updated.id)]);
      notify(`Soundtrack "${selection.title}" attached to "${updated.title}".`);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not attach soundtrack to Wrapped.');
    } finally {
      onConsumePendingSoundtrack?.();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingSoundtrack]);

  const update = (patch: Partial<WrappedProject>) => {
    if (!activeProject) return;
    persistProject({ ...activeProject, ...patch });
  };

  const startProject = (template: WrappedTemplate, type?: WrappedProject['experienceType']) => {
    const matchingType = type || (template.storyStyle === 'friendship' ? 'friends' : template.storyStyle === 'family' ? 'family' : template.storyStyle === 'relationship' ? 'relationship' : template.storyStyle === 'gratitude' || template.storyStyle === 'letter' || template.storyStyle === 'dedication' ? 'appreciation' : 'personal');
    const project = makeProject(template, ownerName || '', matchingType);
    setActiveProject(project);
    setEditorMode('guided');
    setTab('story');
    setUnsavedDirty(false);
    setShowExitConfirm(false);
    setView('editor');
    onProjectsChange([project, ...projects]);
    trackUsageEvent('wrapsCreated');
  };

  const openProject = (project: WrappedProject, preferredMode?: WrappedEditorMode) => {
    setActiveProject(project);
    setEditorMode(preferredMode || project.editorMode || 'guided');
    setTab(preferredMode === 'advanced' ? 'scenes' : 'story');
    setUnsavedDirty(false);
    setShowExitConfirm(false);
    setView('editor');
    if (project.hostedShareId) {
      setLastPublishedUrl(buildHostedLinkUrl(project.hostedShareId));
    } else {
      setLastPublishedUrl('');
    }
  };

  const deleteProject = (project: WrappedProject) => {
    onProjectsChange(projects.filter(item => item.id !== project.id));
    if (activeProject?.id === project.id) setActiveProject(null);
    setConfirmDeleteId('');
    notify('Wrapped project removed. Media remains in your library.');
  };

  const addFiles = async (files: FileList | File[]) => {
    if (!activeProject) return;
    const incoming = Array.from(files);
    if (!incoming.length) return;
    setBusy(true);
    const created: MediaAsset[] = [];
    const errors: string[] = [];
    const checksumSkipped: string[] = [];
    for (const file of incoming) {
      const isImage = ['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/avif'].includes(file.type);
      const isVideo = ['video/mp4', 'video/webm', 'video/quicktime', 'video/ogg'].includes(file.type);
      if (!isImage && !isVideo) { errors.push(`${file.name}: unsupported format`); continue; }
      const maxBytes = isVideo ? 100 * 1024 * 1024 : 25 * 1024 * 1024;
      if (file.size > maxBytes) { errors.push(`${file.name}: exceeds ${isVideo ? '100 MB' : '25 MB'}`); continue; }
      if (file.size === 0) { errors.push(`${file.name}: empty file`); continue; }
      try {
        if (!await hasExpectedMediaSignature(file, file.type)) {
          errors.push(`${file.name}: file content does not match its declared format`);
          continue;
        }
        const id = `wrapped-media-${crypto.randomUUID()}`;
        const safeFile = isImage && file.type === 'image/jpeg' ? await stripJpegMetadata(file) : file;
        const checksum = safeFile.size <= 25 * 1024 * 1024
          ? Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', await safeFile.arrayBuffer())), byte => byte.toString(16).padStart(2, '0')).join('')
          : undefined;
        if (checksum && mediaAssets.concat(created).some(asset => asset.checksum === checksum)) {
          errors.push(`${file.name}: duplicate content already exists in your Media Library`);
          continue;
        }
        await saveMediaBlob(id, safeFile);
        if (isImage) {
          void generateThumbnailProxy(safeFile, 480)
            .then(proxy => (proxy ? saveThumbnailProxy(id, proxy) : undefined))
            .catch(() => {});
        }
        created.push({
          id, name: file.name.slice(0, 180), mimeType: safeFile.type, size: safeFile.size,
          createdAt: new Date(file.lastModified || Date.now()).toISOString(), kind: isVideo ? 'video' : 'image',
          caption: '', tags: [`wrapped-${activeProject.year}`], people: [], syncState: 'local-only', ...(checksum ? { checksum } : {}),
        });
        if (!checksum) checksumSkipped.push(file.name);
      } catch (error) {
        errors.push(`${file.name}: ${error instanceof Error ? error.message : 'could not save'}`);
      }
    }
    if (created.length) {
      onMediaChange([...created, ...mediaAssets.filter(asset => !created.some(item => item.id === asset.id))]);
      update({ mediaIds: [...activeProject.mediaIds, ...created.map(asset => asset.id)] });
    }
    if (fileInput.current) fileInput.current.value = '';
    setBusy(false);
    if (created.length) notify(`${created.length} media file${created.length === 1 ? '' : 's'} added to this Wrapped.`);
    if (errors.length) notify(`Some files were skipped: ${errors.slice(0, 2).join('; ')}${errors.length > 2 ? ` and ${errors.length - 2} more` : ''}.`);
    if (checksumSkipped.length) notify(`${checksumSkipped.length} large video file(s) were added without full-file duplicate hashing to reduce memory use.`);
  };

  const toggleMedia = (asset: MediaAsset) => {
    if (!activeProject) return;
    const has = activeProject.mediaIds.includes(asset.id);
    update({ mediaIds: has ? activeProject.mediaIds.filter(id => id !== asset.id) : [...activeProject.mediaIds, asset.id] });
  };

  const moveMedia = (id: string, direction: -1 | 1) => {
    if (!activeProject) return;
    const index = activeProject.mediaIds.indexOf(id);
    const target = index + direction;
    if (index < 0 || target < 0 || target >= activeProject.mediaIds.length) return;
    const next = [...activeProject.mediaIds];
    [next[index], next[target]] = [next[target], next[index]];
    update({ mediaIds: next });
  };

  const addPerson = () => {
    const value = clean(personInput, 80);
    if (!value || !activeProject || activeProject.people.some(person => person.toLowerCase() === value.toLowerCase())) return;
    update({ people: [...activeProject.people, value] });
    setPersonInput('');
  };

  const exportStoryHtml = async (): Promise<string> => {
    if (!activeProject) throw new Error('Open a Wrapped project first.');
    const embedded = new Map<string, { asset: MediaAsset; dataUrl: string }>();
    let totalBytes = 0;
    for (const asset of selectedAssets) {
      const blob = await getMediaBlob(asset.id);
      if (!blob) throw new Error(`The selected media file “${asset.name}” is missing from this browser. Restore it to the Media Library or remove it from this Wrapped before exporting.`);
      totalBytes += blob.size;
      if (totalBytes > 24 * 1024 * 1024) throw new Error('This keepsake is larger than the 24 MB local export limit. Remove some media or publish a hosted link / MP4 export.');
      embedded.set(asset.id, { asset, dataUrl: await readFileAsDataUrl(blob) });
    }

    const effectiveDesign = resolveEffectiveDesign(activeProject, customWrappedTemplates);
    const typing = getTypographyPairing(effectiveDesign.fontPairing);
    const sceneItems = effectiveScenes.filter(s => !s.hidden);
    const sceneHtml = sceneItems.map((scene, index) => {
      const mIds = getSceneMediaIds(scene);
      const mediaBlocks = mIds
        .map(id => embedded.get(id))
        .filter((item): item is { asset: MediaAsset; dataUrl: string } => Boolean(item))
        .map(media =>
          media.asset.kind === 'video'
            ? `<figure class="scene-media"><video controls playsinline preload="metadata" src="${media.dataUrl}"></video><figcaption>${escapeHtml(media.asset.caption || media.asset.name)}</figcaption></figure>`
            : `<figure class="scene-media"><img loading="lazy" src="${media.dataUrl}" alt="${escapeHtml(media.asset.caption || media.asset.name)}"><figcaption>${escapeHtml(activeProject.photoEdits?.[media.asset.id]?.caption || media.asset.caption || media.asset.name)}</figcaption></figure>`
        )
        .join('');
      const mediaHtml = mediaBlocks ? `<div class="scene-media-grid count-${Math.min(mIds.length, 3)}">${mediaBlocks}</div>` : '';
      const sceneClass = index === 0 ? 'scene scene-opening' : index === sceneItems.length - 1 ? 'scene scene-closing' : 'scene';
      return `<article class="${sceneClass}"><p class="eyebrow">${escapeHtml(scene.label || scene.kind)}</p>${mediaHtml}<h2>${escapeHtml(scene.title)}</h2><p class="scene-body">${escapeHtml(scene.body)}</p></article>`;
    }).join('');

    const bgValue = effectiveDesign.backgroundGradient || effectiveDesign.backgroundColor;
    const fgValue = effectiveDesign.foregroundColor;
    const accentValue = effectiveDesign.accentColor;
    return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow"><title>${escapeHtml(activeProject.title)} · A Year of Us</title><style>*{box-sizing:border-box}body{margin:0;background:${escapeHtml(bgValue)};color:${escapeHtml(fgValue)};font:16px/${effectiveDesign.lineHeight} ${escapeHtml(typing.bodyFont)}}.wrap{max-width:960px;margin:auto;padding:24px}.scene{min-height:45vh;display:flex;flex-direction:column;justify-content:center;text-align:${escapeHtml(effectiveDesign.textAlign)};margin:0 0 18px;padding:clamp(24px,6vw,58px);border:1px solid ${escapeHtml(accentValue)}55;border-radius:${effectiveDesign.borderRadius}px;background:radial-gradient(circle at 85% 10%,${escapeHtml(accentValue)}20,transparent 42%);break-inside:avoid}.scene-opening,.scene-closing{min-height:75vh}.eyebrow{font-size:11px;letter-spacing:.2em;text-transform:uppercase;color:${escapeHtml(accentValue)};font-weight:700}.scene h2{font:${effectiveDesign.headingWeight} clamp(30px,7vw,62px)/1.08 ${escapeHtml(typing.headingFont)};margin:12px 0;letter-spacing:${effectiveDesign.letterSpacing}em}.scene-body{max-width:700px;${effectiveDesign.textAlign === 'center' ? 'margin-inline:auto;' : effectiveDesign.textAlign === 'right' ? 'margin-left:auto;' : ''}white-space:pre-wrap;font-size:clamp(15px,2vw,19px)}.scene-media-grid{display:grid;gap:12px;margin:15px 0 22px}.scene-media-grid.count-2{grid-template-columns:repeat(2,minmax(0,1fr))}.scene-media-grid.count-3{grid-template-columns:repeat(auto-fit,minmax(200px,1fr))}.scene-media{margin:0}.scene-media img,.scene-media video{display:block;width:100%;max-height:60vh;object-fit:contain;border-radius:${Math.max(4, effectiveDesign.borderRadius)}px;background:#080d18}.scene-media figcaption{font-size:12px;opacity:.7;margin-top:8px}.brand-footer{text-align:center;padding:30px 10px;color:${escapeHtml(accentValue)};letter-spacing:.12em;font-size:10px}@page{size:A4;margin:16mm}@media print{.wrap{padding:0}.scene{margin:0;border:0;border-radius:0;min-height:90vh;page-break-after:always}.scene-media video{display:none}}@media(max-width:600px){.wrap{padding:10px}.scene{min-height:40vh;padding:22px 18px;border-radius:14px}.scene-opening,.scene-closing{min-height:68vh}.scene-media-grid.count-2{grid-template-columns:1fr}}</style></head><body><main class="wrap">${sceneHtml}<footer class="brand-footer">A YEAR OF US · ${activeProject.year} → ${activeProject.year + 1}<br>ONE YEAR. COUNTLESS STORIES. ENDLESS REASONS TO BE GRATEFUL.</footer></main></body></html>`;
  };

  const exportHtml = async (print = false) => {
    setBusy(true);
    try {
      const html = await exportStoryHtml();
      if (print) {
        if (!printHtmlDocument(html)) throw new Error('The print view could not be opened in this browser.');
        notify('Print view opened. Choose Save as PDF in your browser.');
      } else {
        downloadBlob(`a-year-of-us-${activeProject?.year || 2026}-wrapped.html`, new Blob([html], { type: 'text/html;charset=utf-8' }));
        notify('Self-contained HTML keepsake downloaded with selected media.');
      }
    } catch (error) {
      notify(error instanceof Error ? error.message : 'Could not export this Wrapped.');
    } finally { setBusy(false); }
  };

  const shareTextLink = async () => {
    if (!activeProject) return;
    const payload: PublicWrappedPayload = {
      kind: 'public-wrapped', version: 1, year: activeProject.year,
      title: clean(activeProject.title, 180), ownerName: clean(activeProject.ownerName, 100),
      recipient: clean(activeProject.recipient, 120), experienceType: activeProject.experienceType,
      templateId: activeProject.templateId, theme: activeProject.theme,
      intro: clean(activeProject.intro, 1500), highlights: clean(activeProject.highlights, 1800),
      achievements: clean(activeProject.achievements, 1200), lessons: clean(activeProject.lessons, 1200),
      gratitude: clean(activeProject.gratitude, 1200), wishes: clean(activeProject.wishes, 1000),
      people: activeProject.people.slice(0, 20), publishedAt: nowIso(),
    };
    try {
      const link = buildFragmentLink('share', payload as unknown as Record<string, unknown>);
      setLastTextLink(link);
      const copied = await copyTextSafely(link);
      if (copied.ok) {
        notify('Text-only Wrapped link copied. Note: static text links carry text in the URL and cannot be remotely revoked.');
      } else {
        notify('Text-only Wrapped link generated below.');
      }
    } catch (error) {
      notify(error instanceof Error ? error.message : 'Could not create a share link. Shorten the text and try again.');
    }
  };

  const publishHostedWrapped = async () => {
    if (!activeProject) return;
    if (!hostConsent) return notify('Please confirm upload consent before publishing a hosted link.');
    if (hostPassword && hostPassword.trim().length < 6) return notify('Choose a password with at least 6 characters, or leave blank.');

    const mode: 'guest-cloud' | 'registered-cloud' =
      storageMode === 'registered-cloud' && isRegistered ? 'registered-cloud' : 'guest-cloud';

    setBusy(true);
    setHostProgress({ pct: 5, label: 'Initialising hosted publication…' });
    const controller = new AbortController();
    publishAbortRef.current = controller;

    try {
      const entry = await publishHostedExperience({
        storageMode: mode,
        ownerId: isRegistered ? ownerId : undefined,
        sourceKind: 'wrapped',
        sourceId: activeProject.id,
        retentionDays: mode === 'guest-cloud' ? hostRetentionDays : undefined,
        password: hostPassword.trim() || undefined,
        consentAccepted: true,
        mediaAssets: selectedAssets,
        payload: {
          kind: 'hosted-wrapped',
          version: 1,
          title: activeProject.title || `My ${activeProject.year} Wrapped`,
          ownerName: activeProject.ownerName || ownerName || 'With gratitude',
          recipient: activeProject.recipient || undefined,
          year: activeProject.year,
          theme: activeProject.theme,
          templateId: activeProject.templateId,
          outputFormat: activeProject.outputFormat,
          story: {
            intro: activeProject.intro,
            highlights: activeProject.highlights,
            achievements: activeProject.achievements,
            lessons: activeProject.lessons,
            gratitude: activeProject.gratitude,
            wishes: activeProject.wishes,
            people: activeProject.people,
          },
          scenes: effectiveScenes.map(s => ({ ...s })),
          mediaIds: selectedAssets.map(a => a.id),
        },
        onProgress: (pct, label) => setHostProgress({ pct, label }),
        signal: controller.signal,
      });

      const url = buildHostedLinkUrl(entry.shareId);
      setLastPublishedUrl(url);
      setHostPassword('');
      update({ status: 'published', storageMode: mode, hostedShareId: entry.shareId });
      onHostedLinksChange?.([entry, ...hostedLinks.filter(l => l.shareId !== entry.shareId)]);
      trackUsageEvent('wrapsShared');
      trackUsageEvent('hostedLinksPublished');
      notify(`Hosted Wrapped link published (${entry.mediaCount} media file(s) uploaded${entry.passwordProtected ? ', password-protected' : ''}).`);
    } catch (error) {
      notify(error instanceof Error ? error.message : 'Hosted upload was interrupted or failed.');
    } finally {
      setBusy(false);
      publishAbortRef.current = null;
    }
  };

  const saveAndPreview = () => {
    if (!activeProject) return;
    if (!activeProject.title.trim() || !activeProject.ownerName.trim()) return notify('Add a title and your name before previewing.');
    setView('preview');
  };

  if (view === 'library') return (
    <section className="wrapped-page">
      <div className="wrapped-hero">
        <div className="wrapped-hero-copy">
          <span className="wrapped-kicker"><Sparkles size={14} /> THE TECHSPACE PRESENTS · WRAPPED STUDIO 4.0</span>
          <h1>A Year of <em>Us.</em></h1>
          <h2>Your year. Your people. Your story.</h2>
          <p>Combine photographs, video clips, soundtracks, sound effects, voice-overs, custom typography and 36 story templates into cinematic personal Wrapped experiences.</p>
          <div className="wrapped-hero-actions">
            <button className="wrapped-primary" onClick={() => setView('templates')}><Sparkles size={16} /> Create your 2026 Wrapped <ArrowRight size={15} /></button>
            <button className="wrapped-secondary" onClick={() => setShowLibraryCloudPanel(v => !v)}><Cloud size={15} /> {showLibraryCloudPanel ? 'Hide Sync & Hosted Links' : `Cloud Sync & Hosted Links (${hostedLinks.length})`}</button>
          </div>
          <div className="wrapped-trust-row">
            <span><LockKeyhole size={13} /> Password & revocation</span>
            <span><Users size={13} /> Guest Cloud Hosting</span>
            <span><Film size={13} /> Trim & MP4 Render</span>
            <span><QrCode size={13} /> Scannable QR</span>
          </div>
        </div>
        <div className="wrapped-hero-art" aria-hidden="true">
          <div className="wrapped-art-orbit" />
          <div className="wrapped-art-photo photo-one">THE MOMENTS</div>
          <div className="wrapped-art-photo photo-two">THE PEOPLE</div>
          <div className="wrapped-art-cover"><small>2026</small><strong>Wrapped</strong><em>Thank you.</em><span>A YEAR OF US</span></div>
          <div className="wrapped-art-spark">✦</div>
        </div>
      </div>

      {recoverableDraft && projects.some(p => p.id === recoverableDraft.projectId) && (
        <div className="draft-recovery-banner" role="region" aria-label="Recover interrupted editing session">
          <div>
            <RotateCcw size={15} />
            <span>
              Resume interrupted session: <strong>{recoverableDraft.title}</strong> ({recoverableDraft.editorMode.replace('-', ' ')}) · autosaved {new Date(recoverableDraft.savedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
            </span>
          </div>
          <div className="draft-recovery-actions">
            <button
              type="button"
              className="wrapped-primary compact"
              onClick={() => {
                const found = projects.find(p => p.id === recoverableDraft.projectId);
                if (found) openProject(found, recoverableDraft.editorMode);
                clearDraftRecoverySnapshot(DRAFT_RECOVERY_KEY);
                setRecoverableDraft(null);
              }}
            >
              Resume draft
            </button>
            <button
              type="button"
              className="wrapped-outline compact"
              onClick={() => {
                clearDraftRecoverySnapshot(DRAFT_RECOVERY_KEY);
                setRecoverableDraft(null);
              }}
            >
              Dismiss
            </button>
          </div>
        </div>
      )}

      <div className="wrapped-access-note">
        <div><span className="wrapped-status-dot" /> {isRegistered ? 'SIGNED-IN EXPERIENCE · CLOUD MEDIA SYNC READY' : 'GUEST EXPERIENCE · LOCAL & GUEST CLOUD HOSTING'} </div>
        <p>{isRegistered ? 'Your account can synchronise Wrapped projects and media across devices via Cloud Media Sync, or publish revocable, password-protected hosted links.' : 'Create without an account. Keep projects 100% local in this browser, export a portable HTML keepsake / MP4 video, or opt into temporary Guest Cloud Hosting to share photos and videos via a revocable link.'}</p>
        {isRegistered && cloudSyncEnabled && <small>Cloud workspace sync is enabled. Use Cloud Sync & Hosted Links above to upload or pull media across devices.</small>}
      </div>

      {showLibraryCloudPanel && (
        <div className="wrapped-cloud-hub">
          <CloudMediaSyncPanel
            isRegistered={isRegistered}
            ownerId={ownerId}
            cloudMediaSecret={cloudMediaSecret}
            projects={projects}
            mediaAssets={mediaAssets}
            conflicts={syncConflicts}
            onEnsureSecret={s => onEnsureCloudSecret?.(s)}
            onProjectsChange={onProjectsChange}
            onMediaChange={onMediaChange}
            onConflictsChange={c => onConflictsChange?.(c)}
            notify={notify}
          />
          <HostedLinksManager
            links={hostedLinks}
            onLinksChange={links => onHostedLinksChange?.(links)}
            notify={notify}
          />
        </div>
      )}

      <div className="wrapped-section-head">
        <div><span className="eyebrow-small">YOUR STORIES</span><h2>Pick up where you left off</h2><p>Drafts save locally automatically and show their exact sync state.</p></div>
        <button className="wrapped-outline" onClick={() => setView('templates')}><Plus size={15} /> New Wrapped</button>
      </div>
      {projects.length ? <div className="wrapped-project-grid">{projects.slice().sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)).map(project => {
        const template = getWrappedTemplate(project.templateId);
        const syncState = deriveProjectSyncState(project, mediaAssets);
        return <article className="wrapped-project-card" key={project.id}>
          <div className="wrapped-project-preview" style={{ background: template.background, color: template.foreground, borderColor: `${template.accent}66` }}>
            <span>{project.year} · {formatSyncStateLabel(syncState).toUpperCase()}</span>
            <strong>{project.title}</strong>
            <i>{template.name}</i>
            <b>{project.mediaIds.length} selected memories · {project.scenes?.length || 'Auto'} scenes</b>
          </div>
          <div className="wrapped-project-meta">
            <div>
              <strong>{project.title}</strong>
              <small>{project.status === 'published' ? 'Published' : 'Draft'} · Updated {new Date(project.updatedAt).toLocaleDateString()}</small>
            </div>
            {confirmDeleteId === project.id ? (
              <button className="wrapped-outline compact danger-btn" onClick={() => deleteProject(project)}>Confirm</button>
            ) : (
              <button className="wrapped-icon-btn" onClick={() => setConfirmDeleteId(project.id)} aria-label={`Delete ${project.title}`}><Trash2 size={15} /></button>
            )}
          </div>
          <button className="wrapped-card-open" onClick={() => openProject(project)}>Continue editing <ArrowRight size={14} /></button>
        </article>;
      })}</div> : <div className="wrapped-empty"><div className="wrapped-empty-icon"><BookOpen size={26} /></div><h3>Your next favourite story starts here.</h3><p>You have no Wrapped projects yet. Choose a template and begin with your real memories.</p><button className="wrapped-primary" onClick={() => setView('templates')}><Sparkles size={15} /> Choose your first template</button></div>}

      <div className="wrapped-collections-row"><div><span className="eyebrow-small">THE TEMPLATE UNIVERSE</span><h2>36 ways to tell your year.</h2><p>Eight curated collections covering personal recaps, creators, family, friends, gratitude, travel, celebrations and new chapters.</p></div><button className="wrapped-outline" onClick={() => setView('templates')}>Browse all 36 templates <ArrowRight size={14} /></button></div>
      <div className="wrapped-mini-templates">{WRAPPED_TEMPLATES.slice(0, 4).map(template => <button key={template.id} onClick={() => startProject(template)} style={{ background: template.background, color: template.foreground, borderColor: `${template.accent}77` }}><span>{template.badge}</span><strong>{template.name}</strong><small>{template.description}</small></button>)}</div>
    </section>
  );

  if (view === 'templates') return (
    <section className="wrapped-page">
      <div className="wrapped-subnav"><button className="wrapped-back" onClick={() => setView('library')}><ArrowLeft size={15} /> Back to Wrapped Studio</button><span>WRAPPED STUDIO 4.0 · TEMPLATE LIBRARY</span></div>
      <div className="wrapped-section-head"><div><span className="eyebrow-small">START WITH A STORY SHAPE</span><h1>Choose your way to remember.</h1><p>Each template includes its own scene recipe, visual palette, typography pairing, frame treatment and media focus.</p></div><span className="wrapped-template-count">{WRAPPED_TEMPLATES.length} BUILT-IN{customWrappedTemplates.length ? ` + ${customWrappedTemplates.length} CUSTOM` : ''}</span></div>
      <div className="wrapped-template-filters">
        <input
          type="search"
          value={templateSearch}
          onChange={e => setTemplateSearch(e.target.value)}
          placeholder="Search templates by name, mood, or collection…"
          aria-label="Search Wrapped templates"
        />
        <div className="wrapped-media-focus-tabs" role="group" aria-label="Filter by media focus">
          {([
            ['all', 'All media'],
            ['photo', 'Photo'],
            ['video', 'Video'],
            ['mixed', 'Mixed'],
            ['text', 'Letter / Text'],
          ] as const).map(([id, label]) => (
            <button key={id} type="button" className={mediaFocusFilter === id ? 'selected' : ''} onClick={() => setMediaFocusFilter(id)}>{label}</button>
          ))}
        </div>
      </div>
      <div className="wrapped-filter-row">{collections.map(item => <button key={item} className={collection === item ? 'selected' : ''} onClick={() => setCollection(item)}>{item === 'My Templates' ? `My Templates (${customWrappedTemplates.length})` : item}</button>)}</div>
      {visibleTemplates.length > 0 ? (
        <div className="wrapped-template-grid">{visibleTemplates.map(template => {
          const profile = getTemplateCreativeProfile(template);
          return (
            <button
              className={`wrapped-template-card template-motion-${profile.animationProfile.motion}`}
              key={template.id}
              onClick={() => startProject(template)}
              style={{ '--template-bg': template.background, '--template-fg': template.foreground, '--template-accent': template.accent } as CSSProperties}
            >
              <div className="wrapped-template-art">
                <span className="wrapped-template-icon">{templateIcon(template.storyStyle)}</span>
                <span className="wrapped-template-pill">{template.badge}</span>
                <strong>{template.name}</strong>
                <i>{template.mediaFocus.toUpperCase()} · {profile.supportedRatios.slice(0, 2).join(' / ')} · ~{profile.recommendedDurationSec}s</i>
                <div className="wrapped-template-lines"><span /><span /><span /></div>
              </div>
              <div className="wrapped-template-info">
                <strong>{template.name}</strong>
                <small>{template.collection} · {profile.artDirection}</small>
                <p>{template.description}</p>
                <span>Use this template <ArrowRight size={13} /></span>
              </div>
            </button>
          );
        })}</div>
      ) : (
        <div className="wrapped-empty"><div className="wrapped-empty-icon"><Sparkles size={24} /></div><h3>No templates match your current filters.</h3><p>Try clearing the search query or selecting All templates.</p><button className="wrapped-outline" onClick={() => { setCollection('All templates'); setMediaFocusFilter('all'); setTemplateSearch(''); }}>Reset filters</button></div>
      )}
    </section>
  );

  if (view === 'preview' && activeProject && activeTemplate) {
    const hostedUrl = activeProject.hostedShareId ? buildHostedLinkUrl(activeProject.hostedShareId) : lastPublishedUrl;
    return <section className="wrapped-page">
      <div className="wrapped-subnav"><button className="wrapped-back" onClick={() => setView('editor')}><ArrowLeft size={15} /> Back to editor</button><span>FULL-STORY PREVIEW · {activeTemplate.name.toUpperCase()}</span></div>
      <div className="wrapped-preview-layout">
        <WrappedStoryPlayer
          project={activeProject}
          scenes={effectiveScenes}
          mediaAssets={mediaAssets}
          userAudioAssets={userAudioAssets}
          customTemplates={customWrappedTemplates}
        />
        <aside className="wrapped-preview-side">
          <span className="eyebrow-small">FULL-STORY PLAYBACK</span>
          <h2>{activeProject.title}</h2>
          <p>Auto-plays with your custom design, mixed-media layouts, continuous soundtrack, timed SFX cues and narration ducking.</p>
          <div className="wrapped-preview-counts">
            <span><ImageIcon size={15} />{selectedAssets.filter(item => item.kind === 'image').length} photos</span>
            <span><Video size={15} />{selectedAssets.filter(item => item.kind === 'video').length} videos</span>
            <span><Layers size={15} />{effectiveScenes.filter(s => !s.hidden).length} scenes</span>
          </div>
          <button className="wrapped-primary" onClick={() => { setTab('share'); setView('editor'); }}><Globe size={15} /> Hosted link, Password & QR</button>
          <button className="wrapped-outline" onClick={() => { setTab('design'); setView('editor'); }}><Sliders size={15} /> Edit Design &amp; Style</button>
          <button className="wrapped-outline" onClick={() => { setTab('export'); setView('editor'); }}><Clapperboard size={15} /> Render MP4 Video</button>
          <button className="wrapped-outline" disabled={busy} onClick={() => void exportHtml(false)}><Download size={15} /> {busy ? 'Preparing…' : 'Download HTML keepsake'}</button>
          <button className="wrapped-outline" disabled={busy} onClick={() => void exportHtml(true)}><FileImage size={15} /> Print / Save as PDF</button>
          <button className="wrapped-share-btn" onClick={() => void shareTextLink()}><Share2 size={15} /> Copy text-only link</button>
          {(hostedUrl || lastTextLink) && (
            <button className="wrapped-outline" onClick={() => setQrModal({ title: activeProject.title, recipient: activeProject.recipient, url: hostedUrl || lastTextLink })}>
              <QrCode size={15} /> Open QR Code
            </button>
          )}
          <button className="wrapped-text-btn" onClick={() => setView('editor')}><Save size={14} /> Return to editor</button>
        </aside>
      </div>
      <QrCodeModal
        open={Boolean(qrModal)}
        title={qrModal?.title || activeProject.title}
        recipient={qrModal?.recipient}
        url={qrModal?.url || ''}
        onClose={() => setQrModal(null)}
        notify={notify}
      />
    </section>;
  }

  if (view === 'editor' && activeProject && activeTemplate) {
    const syncState = deriveProjectSyncState(activeProject, mediaAssets);
    const effectiveDesign = resolveEffectiveDesign(activeProject, customWrappedTemplates);
    const fullWidthTab = tab === 'scenes' || tab === 'video' || tab === 'design' || tab === 'export' || tab === 'share';
    const useMobileWorkspace = isMobileViewport && !forceDesktopEditor && tab !== 'export' && tab !== 'share' && tab !== 'video';

    return (
      <section className="wrapped-page">
        <div className="wrapped-subnav">
          <button className="wrapped-back" onClick={handleExitEditor}><ArrowLeft size={15} /> All projects</button>
          <div className="editor-mode-switcher" role="tablist" aria-label="Editor workflow mode">
            {([
              { id: 'guided', label: 'Guided Edit' },
              { id: 'advanced', label: 'Advanced Edit' },
              { id: 'pro-timeline', label: 'Pro Timeline' },
            ] as const).map(mode => (
              <button
                key={mode.id}
                type="button"
                role="tab"
                aria-selected={editorMode === mode.id}
                className={editorMode === mode.id ? 'active' : ''}
                onClick={() => handleSwitchEditorMode(mode.id)}
              >
                {mode.label}
              </button>
            ))}
          </div>
          <div className="wrapped-subnav-actions">
            {isMobileViewport && (
              <button
                type="button"
                className="wrapped-outline compact"
                onClick={() => setForceDesktopEditor(v => !v)}
              >
                <Smartphone size={13} /> {forceDesktopEditor ? 'Mobile view' : 'All tabs'}
              </button>
            )}
            <span className="wrapped-saved-indicator"><CheckCircle2 size={13} /> {unsavedDirty ? 'Autosaved locally' : formatSyncStateLabel(syncState)}</span>
            <button type="button" className="wrapped-outline compact" onClick={() => { setForceDesktopEditor(true); setEditorMode('guided'); setTab('video'); }}><Volume2 size={14} /> Add sound effects</button>
            <button className="wrapped-outline compact" onClick={saveAndPreview}><Eye size={14} /> Preview</button>
          </div>
        </div>

        {showExitConfirm && (
          <div className="exit-confirm-banner" role="alert">
            <span>Your latest edits are autosaved locally in this browser. Leave the editor now?</span>
            <div className="draft-recovery-actions">
              <button
                type="button"
                className="wrapped-primary compact"
                onClick={() => {
                  setShowExitConfirm(false);
                  setUnsavedDirty(false);
                  clearDraftRecoverySnapshot(DRAFT_RECOVERY_KEY);
                  setView('library');
                }}
              >
                Leave editor
              </button>
              <button type="button" className="wrapped-outline compact" onClick={() => setShowExitConfirm(false)}>
                Keep editing
              </button>
            </div>
          </div>
        )}

        {useMobileWorkspace ? (
          <Suspense fallback={<EditorChunkFallback />}>
            <MobileEditorWorkspace
              project={activeProject}
              scenes={effectiveScenes}
              design={effectiveDesign}
              mediaAssets={mediaAssets}
              onScenesChange={nextScenes => update({ scenes: nextScenes })}
              onDesignPatch={patch => update({ design: { ...effectiveDesign, ...patch } })}
              onProjectPatch={patch => update(patch)}
              onOpenStep={step => {
                setForceDesktopEditor(true);
                if (step === 'preview') {
                  saveAndPreview();
                } else if (step === 'soundtrack') {
                  setEditorMode('guided');
                  setTab('video');
                } else if (step === 'mp4') {
                  setEditorMode('guided');
                  setTab('export');
                } else {
                  setEditorMode('guided');
                  setTab('share');
                }
              }}
              onUploadFiles={files => { if (files) void addFiles(files); }}
              notify={notify}
            />
          </Suspense>
        ) : editorMode === 'pro-timeline' ? (
          <Suspense fallback={<EditorChunkFallback />}>
            <ProTimelineWorkspace
              project={activeProject}
              scenes={effectiveScenes}
              design={effectiveDesign}
              mediaAssets={mediaAssets}
              onScenesChange={nextScenes => update({ scenes: nextScenes })}
              onProjectPatch={patch => update(patch)}
              notify={notify}
            />
          </Suspense>
        ) : (
        <>
        <div className="wrapped-editor-heading">
          <div>
            <span className="eyebrow-small">{editorMode === 'advanced' ? 'ADVANCED CREATIVE STUDIO' : 'GUIDED STORY CREATION'}</span>
            <h1>Build your <em>{activeProject.year} Wrapped.</em></h1>
            <p>Switch seamlessly between Guided Edit, Advanced Edit, and Pro Timeline at any moment without losing edits.</p>
          </div>
          <div className="wrapped-editor-template">
            <span style={{ background: activeTemplate.background, color: activeTemplate.foreground, borderColor: activeTemplate.accent }}>{templateIcon(activeTemplate.storyStyle)}</span>
            <div><strong>{activeTemplate.name}</strong><small>{activeTemplate.collection}</small></div>
            <button className="wrapped-text-btn" onClick={() => setView('templates')}>Change</button>
          </div>
        </div>

        <div className="wrapped-editor-progress wrapped-editor-progress-v32" role="tablist" aria-label="Wrapped editor steps">
          <button type="button" role="tab" aria-selected={tab === 'story'} className={tab === 'story' ? 'active' : ''} onClick={() => setTab('story')}>01 · Story</button>
          <button type="button" role="tab" aria-selected={tab === 'media'} className={tab === 'media' ? 'active' : ''} onClick={() => setTab('media')}>02 · Media</button>
          <button type="button" role="tab" aria-selected={tab === 'people'} className={tab === 'people' ? 'active' : ''} onClick={() => setTab('people')}>03 · People</button>
          <button type="button" role="tab" aria-selected={tab === 'scenes'} className={tab === 'scenes' ? 'active' : ''} onClick={() => setTab('scenes')}><Sliders size={13} /> 04 · Scenes</button>
          <button type="button" role="tab" aria-selected={tab === 'video'} className={tab === 'video' ? 'active' : ''} onClick={() => setTab('video')}><Scissors size={13} /> 05 · Video &amp; Audio</button>
          <button type="button" role="tab" aria-selected={tab === 'design'} className={tab === 'design' ? 'active' : ''} onClick={() => setTab('design')}>06 · Design</button>
          <button type="button" role="tab" aria-selected={tab === 'export'} className={tab === 'export' ? 'active' : ''} onClick={() => setTab('export')}><Clapperboard size={13} /> 07 · MP4</button>
          <button type="button" role="tab" aria-selected={tab === 'share'} className={tab === 'share' ? 'active' : ''} onClick={() => setTab('share')}><Globe size={13} /> 08 · Share & QR</button>
        </div>

        <div className={`wrapped-editor-grid ${tab === 'scenes' || tab === 'video' || tab === 'design' || tab === 'export' || tab === 'share' ? 'wrapped-editor-full' : ''}`}>
          <div className="wrapped-editor-main">
            {tab === 'story' && <div className="wrapped-form-card">
              <div className="wrapped-form-heading">
                <span>01</span>
                <div>
                  <h2>Start with the story.</h2>
                  <p>These details shape your opening, reflection, and closing scenes. Use the optional AI Storytelling Assistant whenever you want wording ideas.</p>
                </div>
                <button type="button" className="wrapped-outline compact" onClick={() => setShowAiPanel(v => !v)}>
                  <Sparkles size={14} /> {showAiPanel ? 'Hide AI Assistant' : 'AI Story Assistant'}
                </button>
              </div>

              {showAiPanel && (
                <AiStoryAssistant
                  fields={[
                    { id: 'intro', label: 'Opening message', value: activeProject.intro },
                    { id: 'highlights', label: 'Favourite moments', value: activeProject.highlights },
                    { id: 'achievements', label: 'Achievements & milestones', value: activeProject.achievements },
                    { id: 'lessons', label: 'Lessons & reflections', value: activeProject.lessons },
                    { id: 'gratitude', label: 'A thank you', value: activeProject.gratitude },
                    { id: 'wishes', label: 'Hopes for the next chapter', value: activeProject.wishes },
                  ]}
                  context={{
                    title: activeProject.title,
                    ownerName: activeProject.ownerName,
                    recipient: activeProject.recipient,
                    year: activeProject.year,
                    people: activeProject.people,
                    sceneTitles: effectiveScenes.map(s => s.title),
                  }}
                  onApply={(fieldId, text) => update({ [fieldId]: text })}
                  notify={notify}
                />
              )}

              <div className="wrapped-form-grid">
                <label>Experience type<select value={activeProject.experienceType} onChange={event => update({ experienceType: event.target.value as WrappedProject['experienceType'] })}>{EXPERIENCE_TYPES.map(item => <option key={item.id} value={item.id}>{item.label}</option>)}</select></label>
                <label>Year<select value={activeProject.year} onChange={event => update({ year: Number(event.target.value) })}>{[2026, 2025, 2024, 2023].map(year => <option key={year} value={year}>{year}</option>)}</select></label>
                <label className="full">Wrapped title<input maxLength={180} value={activeProject.title} onChange={event => update({ title: event.target.value })} placeholder="My 2026, in stories" /></label>
                <label>Your name<input maxLength={100} value={activeProject.ownerName} onChange={event => update({ ownerName: event.target.value })} placeholder="Who is sharing this story?" /></label>
                <label>For someone (optional)<input maxLength={120} value={activeProject.recipient} onChange={event => update({ recipient: event.target.value })} placeholder="A friend, family member or group" /></label>
                <label className="full">Opening message<textarea rows={3} maxLength={2000} value={activeProject.intro} onChange={event => update({ intro: event.target.value })} placeholder="Before the year ends…" /></label>
                <label className="full">Favourite moments<textarea rows={4} maxLength={6000} value={activeProject.highlights} onChange={event => update({ highlights: event.target.value })} placeholder="What moments do you want to remember?" /></label>
                <label className="full">Achievements and milestones<textarea rows={3} maxLength={4000} value={activeProject.achievements} onChange={event => update({ achievements: event.target.value })} placeholder="What are you proud of this year?" /></label>
                <label className="full">Lessons and reflections<textarea rows={3} maxLength={4000} value={activeProject.lessons} onChange={event => update({ lessons: event.target.value })} placeholder="What did this year teach you?" /></label>
                <label className="full">A thank you<textarea rows={3} maxLength={4000} value={activeProject.gratitude} onChange={event => update({ gratitude: event.target.value })} placeholder="To everyone who made this year matter…" /></label>
                <label className="full">Hopes for the next chapter<textarea rows={3} maxLength={3000} value={activeProject.wishes} onChange={event => update({ wishes: event.target.value })} placeholder="Here's to 2027…" /></label>
              </div>
            </div>}

            {tab === 'media' && <div className="wrapped-form-card">
              <div className="wrapped-form-heading"><span>02</span><div><h2>Bring your memories.</h2><p>Select photographs and videos for this Wrapped. Files save locally in IndexedDB and can optionally be synced or hosted when you publish.</p></div></div>
              <div className="wrapped-upload-panel"><div className="wrapped-upload-icon"><Upload size={22} /></div><h3>Add photos and videos</h3><p>JPG, PNG, WebP, GIF, AVIF, MP4, WebM or MOV. Images up to 25 MB and videos up to 100 MB each. File signatures are verified and JPEG EXIF metadata is stripped locally.</p><button className="wrapped-primary" onClick={() => fileInput.current?.click()} disabled={busy}><Plus size={15} />{busy ? 'Adding media…' : 'Choose files'}</button><input ref={fileInput} type="file" accept="image/jpeg,image/png,image/webp,image/gif,image/avif,video/mp4,video/webm,video/quicktime,video/ogg" multiple hidden onChange={event => { if (event.target.files) void addFiles(event.target.files); }} /></div>
              <div className="wrapped-media-summary"><span><ImageIcon size={15} /> {selectedAssets.filter(asset => asset.kind === 'image').length} photos selected</span><span><Video size={15} /> {selectedAssets.filter(asset => asset.kind === 'video').length} videos selected</span><strong>{selectedAssets.length} memories</strong></div>
              {selectedAssets.length > 0 && <div className="wrapped-selected-media">{selectedAssets.map((asset, index) => <article key={asset.id}><div className="wrapped-selected-thumb"><MediaPreview asset={asset} className="wrapped-media-thumb" objectFit="cover" /></div><div className="wrapped-selected-meta"><strong>{asset.name}</strong><small>{asset.kind} · {(asset.size / 1024 / 1024).toFixed(1)} MB · {formatSyncStateLabel(asset.syncState || 'local-only')}</small></div><div className="wrapped-order-controls"><button onClick={() => moveMedia(asset.id, -1)} disabled={index === 0} aria-label="Move media earlier"><ChevronLeft size={14} /></button><button onClick={() => moveMedia(asset.id, 1)} disabled={index === selectedAssets.length - 1} aria-label="Move media later"><ChevronRight size={14} /></button><button onClick={() => toggleMedia(asset)} aria-label="Remove from this Wrapped"><X size={14} /></button></div></article>)}</div>}
              <div className="wrapped-library-picker"><h3>Or choose from your existing Media Library</h3><p>Only items you select will appear in this Wrapped.</p>{visualMediaAssets.length ? <div className="wrapped-library-list">{visualMediaAssets.map(asset => <label key={asset.id} className={activeProject.mediaIds.includes(asset.id) ? 'chosen' : ''}><input type="checkbox" checked={activeProject.mediaIds.includes(asset.id)} onChange={() => toggleMedia(asset)} /><span className="wrapped-file-icon">{asset.kind === 'video' ? <Video size={15} /> : <ImageIcon size={15} />}</span><span><strong>{asset.name}</strong><small>{asset.kind} · {(asset.size / 1024 / 1024).toFixed(1)} MB</small></span><Check size={15} /></label>)}</div> : <p className="wrapped-muted-empty">Your media library is empty. Choose files above to begin.</p>}</div>
            </div>}

            {tab === 'people' && <div className="wrapped-form-card">
              <div className="wrapped-form-heading"><span>03</span><div><h2>Celebrate your people.</h2><p>Add the people you want to recognise. Names are supplied by you; the app never guesses identities from photographs.</p></div></div>
              <div className="wrapped-add-person"><input value={personInput} onChange={event => setPersonInput(event.target.value)} onKeyDown={event => { if (event.key === 'Enter') { event.preventDefault(); addPerson(); } }} maxLength={80} placeholder="Add a name to this story" /><button className="wrapped-primary" onClick={addPerson} disabled={!personInput.trim()}><Plus size={14} /> Add person</button></div>
              {people.length > 0 && <div className="wrapped-known-people"><h3>From your people directory</h3><div>{people.map(person => <button key={person.id} className={activeProject.people.includes(person.name) ? 'selected' : ''} onClick={() => update({ people: activeProject.people.includes(person.name) ? activeProject.people.filter(name => name !== person.name) : [...activeProject.people, person.name] })}><span>{person.initials || person.name.slice(0, 1)}</span>{person.name}{activeProject.people.includes(person.name) && <Check size={13} />}</button>)}</div></div>}
              <div className="wrapped-added-people"><h3>People in this Wrapped</h3>{activeProject.people.length ? activeProject.people.map(name => <span key={name}>{name}<button onClick={() => update({ people: activeProject.people.filter(item => item !== name) })} aria-label={`Remove ${name}`}><X size={12} /></button></span>) : <p>No names added yet. This section is optional.</p>}</div>
              <label className="wrapped-full-label">Personal appreciation for your people<textarea rows={5} maxLength={4000} value={activeProject.gratitude} onChange={event => update({ gratitude: event.target.value })} placeholder="Thank you for showing up, for the laughter, the support and the memories…" /></label>
            </div>}

            {tab === 'scenes' && (
              <Suspense fallback={<EditorChunkFallback />}>
                <SceneEditorWorkspace
                  project={activeProject}
                  mediaAssets={mediaAssets}
                  customTemplates={customWrappedTemplates}
                  onScenesChange={nextScenes => update({ scenes: nextScenes })}
                  notify={notify}
                />
              </Suspense>
            )}

            {tab === 'video' && (
              <div className="wrapped-video-audio-stack">
                <StorySoundtrackPanel
                  project={activeProject}
                  scenes={effectiveScenes}
                  userAudioAssets={userAudioAssets}
                  onProjectPatch={patch => update(patch)}
                  onOpenSoundStudio={onOpenSoundStudio}
                  notify={notify}
                />
                <Suspense fallback={<EditorChunkFallback />}>
                  <VideoEditorStudio
                    project={activeProject}
                    mediaAssets={mediaAssets}
                    onProjectPatch={patch => update(patch)}
                    onVoiceOverSaved={onVoiceOverSaved}
                    notify={notify}
                  />
                </Suspense>
              </div>
            )}

            {tab === 'design' && (
              <Suspense fallback={<EditorChunkFallback />}>
                <DesignStudioPanel
                  project={activeProject}
                  scenes={effectiveScenes}
                  customTemplates={customWrappedTemplates}
                  onProjectPatch={patch => update(patch)}
                  onCustomTemplatesChange={next => onCustomTemplatesChange?.(next)}
                  onOpenTemplates={() => setView('templates')}
                  notify={notify}
                />
              </Suspense>
            )}

            {tab === 'export' && (
              <ErrorBoundary>
                <Suspense fallback={<EditorChunkFallback />}>
                  <Mp4ExportPanel
                    project={activeProject}
                    scenes={effectiveScenes}
                    mediaAssets={mediaAssets}
                    userAudioAssets={userAudioAssets}
                    regionCode={preferredRegion}
                    notify={notify}
                  />
                </Suspense>
              </ErrorBoundary>
            )}

            {tab === 'share' && (
              <div className="wrapped-share-studio">
                <div className="wrapped-form-card">
                  <div className="wrapped-form-heading">
                    <span>08</span>
                    <div>
                      <h2>Publish, Protect & Share</h2>
                      <p>Choose your storage mode: stay 100% local, publish via temporary Guest Cloud Hosting (no account needed) or Registered Cloud Hosting with real server-side password protection and revocation.</p>
                    </div>
                  </div>

                  <div className="storage-mode-selector" role="radiogroup" aria-label="Storage and sharing mode">
                    {([
                      { id: 'guest-cloud', title: 'Guest Cloud Hosting', desc: 'Temporary hosted link with your photos & videos (no account required, configurable 1–30 day retention, revocable).' },
                      { id: 'registered-cloud', title: 'Registered Cloud Hosting', desc: isRegistered ? 'Account-linked hosted link with full media delivery, password lock, and revocation.' : 'Sign in to link hosted experiences to your account (falls back to Guest Cloud if signed out).' },
                      { id: 'local-only', title: 'Local Only / Text Link', desc: 'Zero server upload. Generate a static text-only URL fragment or print to PDF locally.' },
                      { id: 'portable-keepsake', title: 'Portable HTML Keepsake', desc: 'Download a single self-contained HTML file with embedded photos & videos to send privately.' },
                    ] as Array<{ id: StorageMode; title: string; desc: string }>).map(opt => (
                      <button
                        type="button"
                        key={opt.id}
                        className={`storage-mode-card ${storageMode === opt.id ? 'selected' : ''}`}
                        onClick={() => { setStorageMode(opt.id); update({ storageMode: opt.id }); }}
                      >
                        <strong>{opt.title}</strong>
                        <small>{opt.desc}</small>
                      </button>
                    ))}
                  </div>

                  {(storageMode === 'guest-cloud' || storageMode === 'registered-cloud') && (
                    <div className="hosted-publish-form">
                      <div className="wrapped-form-grid">
                        <label>
                          Optional password protection (min 6 characters)
                          <input
                            type="password"
                            value={hostPassword}
                            onChange={e => setHostPassword(e.target.value)}
                            placeholder="Leave blank for open link, or set a password"
                          />
                        </label>
                        <label>
                          {storageMode === 'guest-cloud' ? 'Guest retention period' : 'Optional expiry'}
                          <select value={hostRetentionDays} onChange={e => setHostRetentionDays(Number(e.target.value))}>
                            <option value={7}>7 days</option>
                            <option value={14}>14 days (default)</option>
                            <option value={30}>30 days</option>
                          </select>
                        </label>
                      </div>

                      <label className="ai-consent-box">
                        <input type="checkbox" checked={hostConsent} onChange={e => setHostConsent(e.target.checked)} />
                        <span>I consent to uploading this Wrapped story and {selectedAssets.length} selected media file(s) to the hosted sharing service so recipients with the link can view it. I can revoke or delete this hosted link at any time.</span>
                      </label>

                      <div className="wrapped-hero-actions">
                        {!busy ? (
                          <button type="button" className="wrapped-primary" onClick={() => void publishHostedWrapped()} disabled={!hostConsent}>
                            <Globe size={15} /> Publish Hosted Link ({selectedAssets.length} media)
                          </button>
                        ) : (
                          <button type="button" className="wrapped-outline" onClick={() => publishAbortRef.current?.abort()}>
                            <Square size={14} /> Cancel upload
                          </button>
                        )}
                      </div>

                      {hostProgress && (
                        <div className="mp4-progress-box">
                          <div className="mp4-progress-meta">
                            <strong>{hostProgress.label}</strong>
                            <span>{hostProgress.pct}%</span>
                          </div>
                          <div className="mp4-progress-track">
                            <div className="mp4-progress-fill" style={{ width: `${hostProgress.pct}%` }} />
                          </div>
                        </div>
                      )}

                      {lastPublishedUrl && (
                        <div className="published-link-banner">
                          <div>
                            <strong>Hosted Link Ready</strong>
                            <code>{lastPublishedUrl}</code>
                          </div>
                          <div className="button-row">
                            <button type="button" className="wrapped-outline compact" onClick={() => { void navigator.clipboard?.writeText(lastPublishedUrl); notify('Hosted link copied.'); }}>
                              <Copy size={13} /> Copy
                            </button>
                            <button type="button" className="wrapped-primary compact" onClick={() => setQrModal({ title: activeProject.title, recipient: activeProject.recipient, url: lastPublishedUrl })}>
                              <QrCode size={13} /> QR Code
                            </button>
                            <a className="wrapped-outline compact" href={lastPublishedUrl}>Open viewer</a>
                          </div>
                        </div>
                      )}
                    </div>
                  )}

                  {storageMode === 'local-only' && (
                    <div className="hosted-publish-form">
                      <p>No files leave your device. Generate a text-only link (photos/videos excluded) or print to PDF locally.</p>
                      <div className="button-row">
                        <button type="button" className="wrapped-primary" onClick={() => void shareTextLink()}><Share2 size={15} /> Generate text-only link</button>
                        <button type="button" className="wrapped-outline" onClick={() => void exportHtml(true)}><FileImage size={15} /> Print / Save as PDF</button>
                        {lastTextLink && (
                          <button type="button" className="wrapped-outline" onClick={() => setQrModal({ title: activeProject.title, recipient: activeProject.recipient, url: lastTextLink })}>
                            <QrCode size={15} /> QR Code
                          </button>
                        )}
                      </div>
                    </div>
                  )}

                  {storageMode === 'portable-keepsake' && (
                    <div className="hosted-publish-form">
                      <p>Downloads a self-contained HTML keepsake with your selected photos and videos embedded directly inside the file (up to 24 MB).</p>
                      <div className="button-row">
                        <button type="button" className="wrapped-primary" disabled={busy} onClick={() => void exportHtml(false)}><Download size={15} /> Download HTML keepsake</button>
                        <button type="button" className="wrapped-outline" disabled={busy} onClick={() => void exportHtml(true)}><FileImage size={15} /> Print / Save as PDF</button>
                      </div>
                    </div>
                  )}
                </div>

                <HostedLinksManager
                  links={hostedLinks}
                  onLinksChange={links => onHostedLinksChange?.(links)}
                  notify={notify}
                />
              </div>
            )}

            <div className="wrapped-editor-actions">
              <button className="wrapped-outline" onClick={handleExitEditor}><ArrowLeft size={14} /> Exit editor</button>
              <button className="wrapped-primary" onClick={saveAndPreview}><Eye size={15} /> Preview my Wrapped <ArrowRight size={14} /></button>
            </div>
          </div>

          {!fullWidthTab && (
            <aside className="wrapped-editor-aside">
              <div className="wrapped-aside-card">
                <span className="eyebrow-small">PROJECT CHECKLIST</span>
                <h3>Your story, at a glance</h3>
                <div><CheckCircle2 size={15} /> Title {activeProject.title.trim() ? 'added' : 'needed'}</div>
                <div><CheckCircle2 size={15} /> Creator name {activeProject.ownerName.trim() ? 'added' : 'needed'}</div>
                <div><CheckCircle2 size={15} /> {activeProject.mediaIds.length} media selected</div>
                <div><CheckCircle2 size={15} /> {activeProject.people.length} people added</div>
                <div><CheckCircle2 size={15} /> {effectiveScenes.length} editable scenes</div>
                <p>Switch to <strong>Pro Timeline</strong> for 7-track multitrack &amp; keyframe editing, <strong>05 · Video &amp; Audio</strong> for soundtracks &amp; colour grading, or <strong>07 · MP4</strong> to export verified H.264 video.</p>
              </div>
              <div className="wrapped-aside-card wrapped-aside-tip">
                <Sparkles size={19} />
                <strong>A little creative tip</strong>
                <p>Choose a few meaningful moments rather than every photograph you own. A thoughtful story feels more personal than a crowded timeline.</p>
              </div>
            </aside>
          )}
        </div>
        </>
        )}

        <QrCodeModal
          open={Boolean(qrModal)}
          title={qrModal?.title || activeProject.title}
          recipient={qrModal?.recipient}
          url={qrModal?.url || ''}
          onClose={() => setQrModal(null)}
          notify={notify}
        />
      </section>
    );
  }

  return null;
}

export function SharedWrappedPage({ wrapped }: { wrapped: PublicWrappedPayload }) {
  const [copied, setCopied] = useState(false);
  const [sceneIndex, setSceneIndex] = useState(0);
  const [showQr, setShowQr] = useState(false);
  const palette = getWrappedPalette(wrapped.theme);
  const sharedProject: WrappedProject = {
    id: 'shared-wrapped', year: wrapped.year, title: wrapped.title, ownerName: wrapped.ownerName,
    recipient: wrapped.recipient, experienceType: wrapped.experienceType as WrappedProject['experienceType'],
    templateId: wrapped.templateId, outputFormat: 'vertical', theme: wrapped.theme,
    intro: wrapped.intro, highlights: wrapped.highlights, achievements: wrapped.achievements,
    lessons: wrapped.lessons, gratitude: wrapped.gratitude, wishes: wrapped.wishes,
    people: wrapped.people, mediaIds: [], status: 'published',
    createdAt: wrapped.publishedAt, updatedAt: wrapped.publishedAt,
  };
  const scenes = buildSlides(sharedProject, [], false);
  const currentScene = scenes[sceneIndex] || scenes[0];
  const copyLink = async () => {
    const res = await copyTextSafely(window.location.href);
    if (res.ok) {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } else {
      setCopied(false);
    }
  };
  return <main className="shared-wrapped-shell" style={{ background: palette.background, color: palette.foreground, '--shared-accent': palette.accent } as CSSProperties}>
    <header><span>A YEAR OF US</span><small>THE TECHSPACE PRESENTS</small></header>
    <div className="shared-wrapped-progress" aria-label={`Scene ${sceneIndex + 1} of ${scenes.length}`}>
      {scenes.map((scene, index) => <span key={`${scene.kind}-${index}`} className={index <= sceneIndex ? 'active' : ''} />)}
    </div>
    <article className={`shared-wrapped-scene ${sceneIndex === 0 ? 'opening' : sceneIndex === scenes.length - 1 ? 'closing' : ''}`}>
      <span className="shared-wrapped-kicker">{currentScene.kind.toUpperCase()} · {wrapped.year} WRAPPED</span>
      <h1>{currentScene.title}</h1>
      {sceneIndex === 0 && wrapped.recipient && <p className="shared-wrapped-recipient">A LITTLE SOMETHING FOR {wrapped.recipient.toUpperCase()}</p>}
      <p>{currentScene.body}</p>
      {sceneIndex === 0 && <small>SHARED BY {wrapped.ownerName || 'SOMEONE WHO CARES'}</small>}
      {sceneIndex === scenes.length - 1 && <small>A YEAR OF US · {wrapped.year} → {wrapped.year + 1}</small>}
    </article>
    <nav className="shared-wrapped-controls" aria-label="Wrapped story navigation">
      <button onClick={() => setSceneIndex(index => Math.max(0, index - 1))} disabled={sceneIndex === 0}><ArrowLeft size={15} /> Previous</button>
      <span>{sceneIndex + 1} / {scenes.length}</span>
      <button onClick={() => setSceneIndex(index => Math.min(scenes.length - 1, index + 1))} disabled={sceneIndex === scenes.length - 1}>Next <ArrowRight size={15} /></button>
    </nav>
    <footer>
      <strong>Thank you for being part of the story.</strong>
      <div className="hosted-footer-btns">
        <button onClick={() => void copyLink()}>{copied ? <Check size={14} /> : <Link2 size={14} />} {copied ? 'Link copied' : 'Copy this keepsake link'}</button>
        <button onClick={() => setShowQr(true)}><QrCode size={14} /> QR Code</button>
        <a href="/">Create your own Wrapped <ArrowRight size={13} /></a>
      </div>
    </footer>
    <p className="shared-wrapped-disclaimer">This shared link contains the written story only. Photos and videos are not embedded in the link.</p>
    <QrCodeModal open={showQr} title={wrapped.title} recipient={wrapped.recipient} url={window.location.href} onClose={() => setShowQr(false)} />
  </main>;
}
