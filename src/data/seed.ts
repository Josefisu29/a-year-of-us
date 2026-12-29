import type { SoundStudioState, SoundtrackSelection } from '../types/soundStudio';

export type Person = {
  id: string; name: string; role: string; group: string; email: string;
  birthday: string; note: string; initials: string; color: string; demo: boolean;
};
export type Experience = {
  id: string; type: string; title: string; recipient: string; message: string;
  date: string; status: string; theme: string; favorite: boolean; demo: boolean;
  photo?: string; signature?: string;
  soundEffectId?: string; soundEffectTitle?: string; soundEffectVolume?: number;
  backgroundTrackId?: string;
  backgroundTrackSource?: 'hardcoded' | 'user-audio' | 'online';
  backgroundTrackTitle?: string;
  backgroundTrackVolume?: number;
  backgroundTrackFade?: boolean;
  backgroundTrackAutoplay?: boolean;
  backgroundTrackUrl?: string;
  backgroundTrackProvider?: 'openverse' | 'wikimedia';
  backgroundTrackAttribution?: string;
  backgroundTrackLicenceName?: string;
};
export type Memory = {
  id: string; title: string; date: string; category: string; caption: string;
  theme: string; people: string[]; photo?: string; demo: boolean;
  albumId?: string; mediaIds?: string[]; tags?: string[]; location?: string;
  coverAssetId?: string;
};
export type AlbumFolder = { id: string; name: string; createdAt: string; parentId?: string };
export type Album = { id: string; name: string; description: string; createdAt: string; folderId?: string; coverAssetId?: string; memoryIds: string[] };
export type MediaAsset = {
  id: string; name: string; mimeType: string; size: number; createdAt: string;
  kind: 'image' | 'video' | 'file'; caption: string; tags: string[]; people: string[];
  albumId?: string; folderId?: string; memoryId?: string; checksum?: string;
  syncState?: SyncState; cloudVersion?: number; lastSyncedAt?: string;
};
export type CelebrationGuest = { id: string; name: string; email?: string; status: 'pending' | 'attending' | 'declined' | 'maybe'; note?: string; respondedAt?: string; personId?: string };
export type GuestbookEntry = { id: string; author: string; message: string; createdAt: string };
export type ChecklistItem = { id: string; text: string; done: boolean };
export type Celebration = {
  id: string; title: string; type: string; date: string; endDate?: string; time?: string;
  location?: string; description: string; host: string; theme: string; visibility: 'private' | 'invitation';
  guests: CelebrationGuest[]; guestbook: GuestbookEntry[]; createdAt: string; updatedAt: string;
  coverAssetId?: string; status: 'planning' | 'ready' | 'completed';
  checklist?: ChecklistItem[];
  hostedId?: string;
};
export type JournalEntry = { id: string; title: string; content: string; date: string; mood: string; tags: string[]; attachmentIds: string[]; createdAt: string; updatedAt: string };
export type CreativeDesign = {
  id: string; title: string; recipient: string; message: string; theme: string; font: string;
  align: 'left' | 'center' | 'right'; layout: 'portrait' | 'square' | 'landscape';
  decoration: string; accent: string; photoAssetId?: string; photoFit?: 'cover' | 'contain';
  createdAt: string; updatedAt: string; status: 'draft' | 'approved';
};
export type BusinessRecipient = { id: string; name: string; email: string; group: string; customMessage?: string; approved: boolean };
export type Occasion = {
  id: string; title: string; date: string; person: string; type: string; daysAway: number; demo: boolean;
  recurrence?: 'none' | 'yearly' | 'monthly' | 'weekly'; description?: string; reminderEnabled?: boolean;
};
export type Circle = {
  id: string; name: string; description: string; members: number; contributions: number;
  status: string; theme: string; demo: boolean;
};
export type CircleMember = { id: string; name: string; role: 'owner' | 'contributor' | 'viewer'; joinedAt: string };
export type CircleContribution = { id: string; memberId: string; author: string; title: string; message: string; createdAt: string };
export type SharedSpace = {
  id: string; circleId: string; name: string; description: string; theme: string;
  ownerName: string; role: 'owner' | 'contributor' | 'viewer'; localMemberId: string;
  members: CircleMember[]; contributions: CircleContribution[]; createdAt: string; updatedAt: string;
};
export type SyncState =
  | 'local-only'
  | 'waiting-to-upload'
  | 'uploading'
  | 'synced'
  | 'downloading'
  | 'offline-pending'
  | 'conflict'
  | 'failed'
  | 'retry-required';

export type StorageMode = 'local-only' | 'guest-cloud' | 'registered-cloud' | 'portable-keepsake';

export type MediaCompositionKind =
  | 'full-photo'
  | 'full-video'
  | 'split-screen'
  | 'photo-collage'
  | 'photo-with-video-pip'
  | 'video-with-photo-strip'
  | 'filmstrip'
  | 'memory-grid'
  | 'stacked-scrapbook'
  | 'before-after'
  | 'chronological-timeline'
  | 'full-montage';

export type SceneArchetype =
  | 'opening'
  | 'cinematic-intro'
  | 'photo-hero'
  | 'video-hero'
  | 'photo-collage'
  | 'memory-filmstrip'
  | 'split-screen'
  | 'picture-in-picture'
  | 'timeline'
  | 'monthly-recap'
  | 'stats'
  | 'milestone'
  | 'people'
  | 'appreciation'
  | 'reflection'
  | 'chapter-divider'
  | 'celebration'
  | 'letter'
  | 'future-intentions'
  | 'closing';

export type TypographyPairingId =
  | 'editorial-serif'
  | 'modern-clean'
  | 'cinema-display'
  | 'journal-hand'
  | 'classic-magazine'
  | 'bold-recap';

export type PhotoFilterId =
  | 'none'
  | 'warm'
  | 'bw'
  | 'sepia'
  | 'film'
  | 'matte'
  | 'vivid'
  | 'cool'
  | 'soft';

export type FrameStyleId =
  | 'none'
  | 'thin-border'
  | 'polaroid'
  | 'film-frame'
  | 'rounded-card'
  | 'editorial-mat'
  | 'gold-frame';

export type AnimationPresetId =
  | 'none'
  | 'fade-up'
  | 'fade-soft'
  | 'zoom-in'
  | 'zoom-out'
  | 'slide-left'
  | 'slide-right'
  | 'blur-reveal';

export type MotionPresetId =
  | 'static'
  | 'ken-burns-in'
  | 'ken-burns-out'
  | 'pan-left'
  | 'pan-right'
  | 'drift-warm'
  | 'subtle-pulse';

export type TextPlacementId = 'top' | 'center' | 'bottom' | 'overlay-bottom' | 'split';

export type ColourGradeId = 'none' | 'golden' | 'vintage' | 'cinema-teal' | 'rose-warm' | 'midnight-blue' | 'crisp-mono';

export type KeyframeEasing = 'linear' | 'ease-in' | 'ease-out' | 'ease-in-out' | 'spring';

export type LayerKeyframe = {
  timeSec: number;
  x?: number;
  y?: number;
  scale?: number;
  rotation?: number;
  opacity?: number;
  easing?: KeyframeEasing;
};

export type ColourAdjustments = {
  brightness?: number; // 40..180, default 100
  contrast?: number; // 40..180, default 100
  saturation?: number; // 0..200, default 100
  warmth?: number; // -100..100, default 0
};

export type SceneLayerKind = 'image' | 'video' | 'text' | 'shape' | 'overlay';

export type SceneLayer = {
  id: string;
  kind: SceneLayerKind;
  name: string;
  mediaId?: string;
  text?: string;
  shapeKind?: 'rect' | 'pill' | 'circle' | 'line' | 'frame';
  overlayKind?: 'scrim' | 'glow' | 'frame-border' | 'light-leak';
  color?: string;
  backgroundColor?: string;
  fontSize?: number; // relative px scale 14..72
  x: number; // 0..100%
  y: number; // 0..100%
  width: number; // 10..100%
  height: number; // 8..100%
  scale: number; // 0.2..3
  rotation: number; // -180..180 deg
  opacity: number; // 0..1
  zIndex: number;
  visible?: boolean;
  locked?: boolean;
  filter?: PhotoFilterId;
  colourAdjustments?: ColourAdjustments;
  keyframes?: LayerKeyframe[];
};

export type TimelineTrackState = {
  id: 'video' | 'image' | 'text' | 'overlay' | 'music' | 'sfx' | 'narration';
  label: string;
  kind: 'video' | 'image' | 'text' | 'overlay' | 'music' | 'sfx' | 'narration';
  visible: boolean;
  locked: boolean;
  muted: boolean;
};

export type WrappedEditorMode = 'guided' | 'advanced' | 'pro-timeline';

export type PhotoEditConfig = {
  mediaId: string;
  cropX: number; // 0..100 focal point X%
  cropY: number; // 0..100 focal point Y%
  zoom: number; // 1.0..2.5
  fit: 'cover' | 'contain';
  rotation: 0 | 90 | 180 | 270;
  filter: PhotoFilterId;
  frameStyle: FrameStyleId;
  borderRadius?: number; // px 0..32
  caption?: string;
  colourAdjustments?: ColourAdjustments;
};

export type VideoEditConfig = {
  mediaId: string;
  trimStart: number;
  trimEnd: number;
  muted: boolean;
  volume: number; // 0 to 1
  rotation: 0 | 90 | 180 | 270;
  aspectRatio: '9:16' | '16:9' | '1:1' | 'auto';
  coverFrameTime?: number;
  coverFrameDataUrl?: string;
  caption?: string;
  durationSec?: number;
  // v4.0+ non-destructive controls
  playbackSpeed?: number; // 0.5..2.0
  cropX?: number; // 0..100
  cropY?: number; // 0..100
  zoom?: number; // 1.0..2.5
  fit?: 'cover' | 'contain';
  filter?: PhotoFilterId;
  frameStyle?: FrameStyleId;
  colourAdjustments?: ColourAdjustments;
};

export type AudioTrackConfig = {
  mode: 'original' | 'muted' | 'soundtrack' | 'mixed';
  soundtrackMediaId?: string;
  soundtrackName?: string;
  soundtrackVolume: number; // 0 to 1
  originalVolume: number; // 0 to 1
  fadeInSec: number;
  fadeOutSec: number;
};

export type SceneDesignOverride = {
  backgroundColor?: string;
  backgroundGradient?: string;
  foregroundColor?: string;
  accentColor?: string;
  backgroundImageId?: string;
  overlayOpacity?: number; // 0..0.9
  fontPairing?: TypographyPairingId;
  headingScale?: number; // 0.7..1.4
  bodyScale?: number; // 0.8..1.3
  headingWeight?: 400 | 500 | 600 | 700;
  textAlign?: 'left' | 'center' | 'right';
  letterSpacing?: number; // -0.04..0.14 em
  lineHeight?: number; // 1.1..1.9
  textPlacement?: TextPlacementId;
  frameStyle?: FrameStyleId;
  borderRadius?: number;
  shadowStyle?: 'none' | 'soft' | 'deep' | 'editorial';
  vignette?: number; // 0..1
  grain?: number; // 0..1
  lightLeak?: number; // 0..1
  blur?: number; // 0..16 px
  colourGrade?: ColourGradeId;
  entranceAnim?: AnimationPresetId;
  exitAnim?: AnimationPresetId;
  motionPreset?: MotionPresetId;
  motionIntensity?: number; // 0..1
  showOverlayLabel?: boolean;
  showCaption?: boolean;
};

export type WrappedDesignSettings = {
  backgroundColor: string;
  backgroundGradient?: string;
  foregroundColor: string;
  accentColor: string;
  backgroundImageId?: string;
  overlayOpacity: number; // 0..0.9
  fontPairing: TypographyPairingId;
  headingScale: number;
  bodyScale: number;
  headingWeight: 400 | 500 | 600 | 700;
  textAlign: 'left' | 'center' | 'right';
  letterSpacing: number;
  lineHeight: number;
  textPlacement: TextPlacementId;
  frameStyle: FrameStyleId;
  borderRadius: number;
  shadowStyle: 'none' | 'soft' | 'deep' | 'editorial';
  photoFilter: PhotoFilterId;
  vignette: number;
  grain: number;
  lightLeak: number;
  blur: number;
  colourGrade: ColourGradeId;
  defaultTransition: 'fade' | 'slide' | 'zoom' | 'cut';
  entranceAnim: AnimationPresetId;
  exitAnim: AnimationPresetId;
  motionPreset: MotionPresetId;
  motionIntensity: number; // 0..1
  soundtrackMood?: string;
  includeVideoAudio?: boolean;
  videoAudioVolume?: number; // 0..1
};

export type CustomTemplateSceneStep = {
  archetype: SceneArchetype;
  kind: WrappedScene['kind'];
  label: string;
  titleHint: string;
  bodyHint?: string;
  composition: MediaCompositionKind;
  durationSec: number;
  transition: 'fade' | 'slide' | 'zoom' | 'cut';
  mediaPreference?: 'any' | 'photo' | 'video' | 'mixed' | 'none';
};

export type CustomWrappedTemplate = {
  id: string;
  name: string;
  collection: string;
  description: string;
  baseTemplateId?: string;
  accent: string;
  background: string;
  foreground: string;
  format: 'vertical' | 'cinematic' | 'square' | 'print';
  mediaFocus: 'mixed' | 'photo' | 'video' | 'text';
  badge: string;
  design: WrappedDesignSettings;
  sceneRecipe: CustomTemplateSceneStep[];
  soundtrackMood?: string;
  createdAt: string;
  updatedAt: string;
  isCustom: true;
};

export type AudioLayerItem = {
  id: string;
  kind: 'music' | 'sfx' | 'narration' | 'ambient';
  title: string;
  assetId: string;
  startAtSec: number;
  durationSec: number;
  volume: number;
  fadeInSec?: number;
  fadeOutSec?: number;
};

export type WrappedScene = {
  id: string;
  kind: 'opening' | 'media' | 'highlights' | 'milestones' | 'reflection' | 'people' | 'gratitude' | 'wishes' | 'stats' | 'closing' | 'custom';
  label: string;
  title: string;
  body: string;
  mediaId?: string;
  durationSec: number;
  locked?: boolean;
  hidden?: boolean;
  group?: string;
  transition?: 'fade' | 'slide' | 'zoom' | 'cut';
  soundEffectId?: string;
  soundEffectVolume?: number;
  // v4.0 extensions (optional for backward compatibility)
  archetype?: SceneArchetype;
  composition?: MediaCompositionKind;
  mediaIds?: string[];
  subtitle?: string;
  design?: SceneDesignOverride;
  soundEffectOffsetSec?: number;
  soundEffectTitle?: string;
  entranceAnim?: AnimationPresetId;
  exitAnim?: AnimationPresetId;
  motionIntensity?: number;
  notes?: string;
  // v4.5+ multi-layer composition & keyframes
  layers?: SceneLayer[];
};

export type WrappedProject = {
  id: string;
  year: number;
  title: string;
  ownerName: string;
  recipient: string;
  experienceType: 'personal' | 'creator' | 'family' | 'friends' | 'relationship' | 'appreciation' | 'community';
  templateId: string;
  outputFormat: 'vertical' | 'cinematic' | 'square' | 'print';
  theme: 'midnight' | 'warm' | 'celebration';
  intro: string;
  highlights: string;
  achievements: string;
  lessons: string;
  gratitude: string;
  wishes: string;
  people: string[];
  mediaIds: string[];
  status: 'draft' | 'published';
  createdAt: string;
  updatedAt: string;
  // v3.2.0+ extensions (all optional for backward compatibility)
  scenes?: WrappedScene[];
  videoEdits?: Record<string, VideoEditConfig>;
  audioTrack?: AudioTrackConfig;
  soundtrack?: SoundtrackSelection;
  storageMode?: StorageMode;
  syncState?: SyncState;
  syncVersion?: number;
  lastSyncedAt?: string;
  hostedShareId?: string;
  // v4.0+ extensions (all optional for backward compatibility)
  design?: WrappedDesignSettings;
  photoEdits?: Record<string, PhotoEditConfig>;
  customTemplateId?: string;
  audioLayers?: AudioLayerItem[];
  // v4.5+ Pro Timeline, editor mode & archive state
  timelineTracks?: TimelineTrackState[];
  editorMode?: WrappedEditorMode;
  archived?: boolean;
};

export type HostedLinkStatus =
  | 'draft'
  | 'published'
  | 'active'
  | 'password-protected'
  | 'expired'
  | 'revoked'
  | 'deleted';

export type HostedLinkEntry = {
  shareId: string;
  ownerToken: string;
  title: string;
  recipient?: string;
  sourceKind: 'wrapped' | 'campaign-recipient' | 'experience';
  sourceId: string;
  storageMode: 'guest-cloud' | 'registered-cloud';
  status: HostedLinkStatus;
  passwordProtected: boolean;
  version: number;
  createdAt: string;
  updatedAt: string;
  expiresAt?: string;
  revokedAt?: string;
  mediaCount: number;
};

export type SyncConflictEntry = {
  conflictId: string;
  projectId: string;
  projectTitle: string;
  detectedAt: string;
  clientBaseVersion: number;
  serverVersion: number;
  localSnapshot: WrappedProject;
  serverSnapshot: WrappedProject;
};

export type CampaignRecipientStatus = 'draft' | 'ready' | 'published' | 'shared' | 'archived';

export type CampaignRecipient = {
  id: string;
  personId?: string;
  name: string;
  relationship: string;
  category: string;
  email?: string;
  openingLine: string;
  message: string;
  wishes: string;
  signature: string;
  templateId: string;
  theme: 'midnight' | 'warm' | 'celebration';
  mediaIds: string[];
  customSceneTitles?: string[];
  status: CampaignRecipientStatus;
  hostedShareId?: string;
  fragmentShareUrl?: string;
  passwordProtected?: boolean;
  updatedAt: string;
};

export type AppreciationCampaign = {
  id: string;
  name: string;
  occasion: string;
  year: number;
  ownerName: string;
  description: string;
  defaultTemplateId: string;
  defaultTheme: 'midnight' | 'warm' | 'celebration';
  status: 'active' | 'archived';
  recipients: CampaignRecipient[];
  createdAt: string;
  updatedAt: string;
};

export type NotificationSettings = {
  enabled: boolean; time: string; lastDelivered: Record<string, string>;
  leadDays?: number[];
};

export type Letter = {
  id: string; title: string; recipient: string; scheduled: string; status: string;
  excerpt: string; demo: boolean; content?: string; attachmentIds?: string[]; reminderSentAt?: string;
  sealedUntilDate?: boolean; unsealedAt?: string;
};
export type InboxItem = {
  id: string; sender: string; title: string; message: string; date: string;
  kind: string; unread: boolean; demo: boolean;
};
export type Campaign = {
  id: string; name: string; audience: string; recipients: number; status: string;
  date: string; theme: string; demo: boolean; recipientsList?: BusinessRecipient[];
  messageTemplate?: string; brandName?: string; approvalNotes?: string;
};
export type Template = {
  id: string; name: string; category: string; description: string; theme: string;
  style: string; demo: boolean;
  layout?: 'portrait' | 'square' | 'landscape';
  font?: string;
  align?: 'left' | 'center' | 'right';
  decoration?: string;
  accent?: string;
  defaultTitle?: string;
  defaultMessage?: string;
};
export type Workspace = {
  people: Person[]; experiences: Experience[]; memories: Memory[];
  occasions: Occasion[]; circles: Circle[]; letters: Letter[];
  inbox: InboxItem[]; campaigns: Campaign[]; templates: Template[];
  sharedSpaces: SharedSpace[]; notificationSettings: NotificationSettings;
  demoMode: boolean; workspaceName: string; createdAt: string;
  albums: Album[]; folders: AlbumFolder[]; mediaAssets: MediaAsset[];
  celebrations: Celebration[]; journalEntries: JournalEntry[]; designs: CreativeDesign[];
  ownerDisplayName?: string;
  wrappedProjects: WrappedProject[];
  customWrappedTemplates?: CustomWrappedTemplate[];
  appreciationCampaigns?: AppreciationCampaign[];
  hostedLinks?: HostedLinkEntry[];
  syncConflicts?: SyncConflictEntry[];
  cloudMediaSecret?: string;
  lastBackupAt?: string;
  lastBackupRecordCount?: number;
  lastCloudSyncAt?: string;
  cloudSyncEnabled?: boolean;
  liveCircleIds?: string[];
  soundStudio?: SoundStudioState;
};

export const STARTER_TEMPLATES: Template[] = [
  {
    id: 'tpl-warm-gratitude',
    name: 'Evergreen Gratitude',
    category: 'Appreciation',
    description: 'Classic botanical note card with refined serif typography and gold corner ornaments.',
    theme: 'evergreen',
    style: 'Editorial Serif',
    demo: false,
    layout: 'portrait',
    font: 'Playfair Display',
    align: 'center',
    decoration: 'corner-gold',
    accent: '#c6a66e',
    defaultTitle: 'Thank you for being in my corner',
    defaultMessage: 'For the quiet kindness, the steady encouragement, and the moments you made brighter just by showing up.'
  },
  {
    id: 'tpl-birthday-toast',
    name: 'Champagne Birthday',
    category: 'Birthday',
    description: 'Warm champagne celebration card framed with a classic double border.',
    theme: 'champagne',
    style: 'Double Border',
    demo: false,
    layout: 'square',
    font: 'Playfair Display',
    align: 'center',
    decoration: 'double-border',
    accent: '#b79d6c',
    defaultTitle: 'Wishing you a luminous year ahead',
    defaultMessage: 'May this next chapter bring restful mornings, generous laughter, and memories worth keeping forever.'
  },
  {
    id: 'tpl-holiday-hearth',
    name: 'Cranberry Keepsake',
    category: 'Holiday',
    description: 'Rich seasonal landscape greeting card designed for print and photo framing.',
    theme: 'cranberry',
    style: 'Seasonal Landscape',
    demo: false,
    layout: 'landscape',
    font: 'Georgia',
    align: 'left',
    decoration: 'botanical-rule',
    accent: '#d8b980',
    defaultTitle: 'Warmth from our table to yours',
    defaultMessage: 'Thinking of you across the miles and grateful for every memory we shared this year.'
  },
  {
    id: 'tpl-milestone-midnight',
    name: 'Midnight Milestone',
    category: 'Milestone',
    description: 'Deep evening palette for anniversaries, graduations, and career achievements.',
    theme: 'midnight',
    style: 'Evening Formal',
    demo: false,
    layout: 'portrait',
    font: 'Playfair Display',
    align: 'center',
    decoration: 'double-border',
    accent: '#d5bd8a',
    defaultTitle: 'Here is to everything you have built',
    defaultMessage: 'Watching you reach this milestone has been an inspiration. Proud of every step that brought you here.'
  },
  {
    id: 'tpl-linen-letter',
    name: 'Linen Letterpress',
    category: 'Everyday Note',
    description: 'Minimalist parchment layout with clean sans typography for understated notes.',
    theme: 'linen',
    style: 'Minimalist',
    demo: false,
    layout: 'portrait',
    font: 'DM Sans',
    align: 'left',
    decoration: 'botanical-rule',
    accent: '#21483d',
    defaultTitle: 'A quiet note of appreciation',
    defaultMessage: 'Just wanted to pause and tell you how much your thoughtfulness meant to me this week.'
  },
  {
    id: 'tpl-terracotta-gathering',
    name: 'Terracotta Invitation',
    category: 'Gathering',
    description: 'Sunlit terracotta card ideal for dinners, reunions, and weekend celebrations.',
    theme: 'terracotta',
    style: 'Warm Modern',
    demo: false,
    layout: 'landscape',
    font: 'Playfair Display',
    align: 'center',
    decoration: 'corner-gold',
    accent: '#e2c590',
    defaultTitle: 'Come gather with us',
    defaultMessage: 'Good conversation, shared stories, and an unhurried evening together. We would love to have you there.'
  }
];

export const WRITING_PROMPTS: string[] = [
  'Who made an ordinary day unexpectedly lighter this week?',
  'What small moment from this month do I never want to forget?',
  'What am I proud of navigating quietly over the past few weeks?',
  'If I could thank one person for something from years ago, what would I say?',
  'What sounds, places, or meals felt most like home lately?',
  'What hope am I carrying into the next season?'
];

export function createEmptyWorkspace(): Workspace {
  return {
    people: [], experiences: [], memories: [], occasions: [], circles: [], letters: [], inbox: [], campaigns: [],
    templates: [], sharedSpaces: [], albums: [], folders: [], mediaAssets: [], celebrations: [], journalEntries: [], designs: [], wrappedProjects: [], customWrappedTemplates: [],
    appreciationCampaigns: [], hostedLinks: [], syncConflicts: [],
    notificationSettings: { enabled: false, time: '09:00', lastDelivered: {}, leadDays: [7, 1, 0] },
    demoMode: false, workspaceName: 'My Year of Us', createdAt: new Date().toISOString(),
    ownerDisplayName: '',
    liveCircleIds: []
  };
}
