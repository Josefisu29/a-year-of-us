import type { AudioAsset, AudioLicence, StoryMood } from '../../types/soundStudio';
import { sanitizeAudioFileName } from './audioMetadataService';

export interface AiPromptTemplate {
  id: string;
  label: string;
  mood: StoryMood;
  genre: string;
  bpmHint: string;
  prompt: string;
}

export interface AiMusicGenerationProvider {
  readonly id: string;
  readonly name: string;
  readonly modelName: string;
  readonly mode: 'external-free-web' | 'self-hosted-optional';
  readonly enabledByDefault: boolean;
  readonly requiresPaidApi: boolean;
  readonly externalUrl?: string;
  readonly termsUrl?: string;
  readonly summary: string;
  readonly licensingNote: string;
  readonly prerequisites?: string[];
}

export const ACE_STEP_FREE_PROVIDER: AiMusicGenerationProvider = {
  id: 'ace-step-1.5-external-free',
  name: 'ACE-Step 1.5 (ACE Music Free Generator)',
  modelName: 'ACE-Step 1.5',
  mode: 'external-free-web',
  enabledByDefault: true,
  requiresPaidApi: false,
  externalUrl: 'https://acemusic.ai',
  termsUrl: 'https://acemusic.ai/terms',
  summary:
    'Free external web generation workflow. Open ACE Music in a new tab, compose your track with ACE-Step 1.5, download the authorised MP3/WAV output, and import it locally into A Year of Us.',
  licensingNote:
    'ACE Music’s free web generator and paid developer API are separate products. A Year of Us does not scrape or automate ACE Music and does not claim direct in-app AI generation. Only outputs generated under ACE-Step 1.5’s free commercial-use terms should be marked commercially authorised. AI-generated music does not guarantee copyright ownership, exclusivity, or universal rights clearance.',
};

export const SELF_HOSTED_OPENSOURCE_PROVIDER: AiMusicGenerationProvider = {
  id: 'self-hosted-open-source',
  name: 'Owner-Operated Self-Hosted Open-Source Model (Optional)',
  modelName: 'Configurable Self-Hosted Checkpoint',
  mode: 'self-hosted-optional',
  enabledByDefault: false,
  requiresPaidApi: false,
  summary:
    'Disabled by default. Reserved adapter slot for an owner-operated local or self-hosted open-source audio generator once hardware capacity and model-weight licences are verified.',
  licensingNote:
    'A Year of Us never automatically downloads large AI model weights onto your device and never connects to hidden paid inference endpoints.',
  prerequisites: [
    'Verified owner-operated GPU/CPU hardware or self-hosted inference server',
    'Audited open-source model-weight licence permitting intended story/export use',
    'Documented output permissions and attribution policy',
    'Zero hidden paid inference fees',
  ],
};

export const AI_MUSIC_PROVIDERS: AiMusicGenerationProvider[] = [
  ACE_STEP_FREE_PROVIDER,
  SELF_HOSTED_OPENSOURCE_PROVIDER,
];

export const ACE_STEP_PROMPT_TEMPLATES: AiPromptTemplate[] = [
  {
    id: 'prompt-family-memories',
    label: 'Family memories',
    mood: 'family',
    genre: 'Warm Acoustic Piano & Folk',
    bpmHint: '84 BPM',
    prompt:
      'Warm felt piano, soft fingerpicked acoustic guitar, gentle upright bass, nostalgic family dinner warmth, tender emotional arc, instrumental only, 84 BPM, clean studio mix',
  },
  {
    id: 'prompt-friendship',
    label: 'Friendship',
    mood: 'friendship',
    genre: 'Indie Acoustic & Claps',
    bpmHint: '108 BPM',
    prompt:
      'Uplifting acoustic guitar strums, sunny Rhodes chords, subtle handclaps and light shaker groove, joyful road-trip energy with close friends, instrumental only, 108 BPM',
  },
  {
    id: 'prompt-love',
    label: 'Love',
    mood: 'romantic',
    genre: 'Intimate Piano & Strings',
    bpmHint: '74 BPM',
    prompt:
      'Intimate solo grand piano with silky cello and warm string swells, romantic evening glow, gentle dynamics with room for voiceover, instrumental only, 74 BPM',
  },
  {
    id: 'prompt-gratitude',
    label: 'Gratitude',
    mood: 'gratitude',
    genre: 'Warm Rhodes & Acoustic',
    bpmHint: '80 BPM',
    prompt:
      'Heartfelt warm electric piano, delicate acoustic arpeggios, soft ambient pad, sincere thank-you mood, calm hopeful resolution, instrumental only, 80 BPM',
  },
  {
    id: 'prompt-celebrations',
    label: 'Celebrations',
    mood: 'celebration',
    genre: 'Festive Pop Instrumental',
    bpmHint: '116 BPM',
    prompt:
      'Joyful celebration instrumental with bright marimba hooks, warm brass stabs, bouncy bassline, crisp celebratory percussion, uplifting birthday and milestone energy, 116 BPM',
  },
  {
    id: 'prompt-new-year',
    label: 'New Year',
    mood: 'new-year',
    genre: 'Anthemic Cinematic Synth',
    bpmHint: '112 BPM',
    prompt:
      'Hopeful New Year anthem building from shimmering piano and bells into soaring strings and steady inspirational drums, fresh-chapter optimism, instrumental only, 112 BPM',
  },
  {
    id: 'prompt-emotional-storytelling',
    label: 'Emotional storytelling',
    mood: 'emotional',
    genre: 'Modern Chamber Piano',
    bpmHint: '72 BPM',
    prompt:
      'Expressive cinematic piano melody accompanied by warm viola and gentle swelling strings, reflective turning-point storytelling, delicate emotional build, instrumental only, 72 BPM',
  },
  {
    id: 'prompt-nostalgic-memories',
    label: 'Nostalgic memories',
    mood: 'nostalgic',
    genre: 'Lo-Fi Warm Tape Piano',
    bpmHint: '82 BPM',
    prompt:
      'Sun-drenched nostalgic electric piano with gentle warm vinyl texture, soft brushed drums, golden-hour throwback feeling for photo slideshows, instrumental only, 82 BPM',
  },
  {
    id: 'prompt-nigerian-fusion',
    label: 'Nigerian instrumental fusion',
    mood: 'happy',
    genre: 'Afro-Acoustic & Highlife Fusion',
    bpmHint: '104 BPM',
    prompt:
      'Warm Lagos sunset Afro-acoustic instrumental fusion, clean highlife electric guitar melodies, mellow log drum and shaker groove, soft kalimba and Rhodes chords, joyful heartfelt vibe, instrumental only, 104 BPM',
  },
  {
    id: 'prompt-cinematic-storytelling',
    label: 'Cinematic storytelling',
    mood: 'cinematic',
    genre: 'Editorial Film Score',
    bpmHint: '90 BPM',
    prompt:
      'Sweeping documentary film score with resonant piano ostinato, lush orchestral strings, subtle warm percussion pulse, inspiring annual year-in-review finale, instrumental only, 90 BPM',
  },
];

export function buildAiImportedLicence(params: {
  assetId: string;
  title: string;
  generationModel: string;
  generationDate: string;
  provider: string;
  termsUrl: string;
  commercialAuthorised: boolean;
  userRightsConfirmed: boolean;
}): AudioLicence {
  const allowedExport = params.userRightsConfirmed;
  return {
    licenceId: `ai-import-${params.assetId}`,
    licenceName: params.commercialAuthorised
      ? `${params.generationModel} Free Commercial-Use Terms (User Recorded)`
      : `${params.generationModel} Personal Use Import (User Recorded)`,
    licenceUrl: params.termsUrl,
    provider: params.provider,
    sourceUrl: ACE_STEP_FREE_PROVIDER.externalUrl,
    assetType: 'ai-generated',
    reference: `AI-IMPORT-${params.assetId.slice(-8).toUpperCase()}`,
    permittedTerritories: ['GLOBAL'],
    validFrom: params.generationDate,
    generationModel: params.generationModel,
    generationDate: params.generationDate,
    summary: params.commercialAuthorised
      ? `Imported ${params.generationModel} output recorded under the provider’s free commercial-use terms on ${params.generationDate}. AI generation does not guarantee copyright ownership, exclusivity, or universal rights clearance.`
      : `Imported ${params.generationModel} output recorded for personal storytelling on ${params.generationDate}. Mark commercially authorised only if covered by the provider’s free commercial-use terms.`,
    rights: {
      websitePlayback: true,
      audiovisualSync: allowedExport,
      download: true,
      socialSharing: allowedExport,
      userGeneratedExport: allowedExport,
      commercialUse: params.commercialAuthorised,
      modificationPermitted: true,
      inAppDistribution: false,
      offlineUse: true,
      attributionRequired: false,
      attributionText: `Generated with ${params.generationModel} via ${params.provider}`,
      commercialRestrictions: params.commercialAuthorised
        ? 'Subject to ACE-Step 1.5 free commercial-use terms; AI outputs do not carry guaranteed copyright exclusivity.'
        : 'Personal use only unless covered by the generator’s commercial-use terms.',
      explicitContent: false,
      verificationStatus: allowedExport ? 'user-declared' : 'pending',
      lifecycleState: allowedExport ? 'approved' : 'pending',
    },
  };
}

export function createAiImportedAudioAsset(params: {
  id: string;
  mediaBlobId: string;
  fileName: string;
  title?: string;
  mimeType: string;
  sizeBytes: number;
  durationSec: number;
  sampleRate?: number;
  channels?: number;
  generationModel?: string;
  generationDate?: string;
  generationProvider?: string;
  generationTermsUrl?: string;
  commercialAuthorised: boolean;
  userRightsConfirmed: boolean;
  notes?: string;
}): AudioAsset {
  const safeFileName = sanitizeAudioFileName(params.fileName);
  const defaultTitle = safeFileName.replace(/\.[^.]+$/, '').trim() || 'ACE-Step Soundtrack';
  const title = (params.title || defaultTitle).trim().slice(0, 120);
  const generationModel = (params.generationModel || 'ACE-Step 1.5').trim().slice(0, 80);
  const generationDate = (params.generationDate || new Date().toISOString().slice(0, 10)).trim();
  const generationProvider = (params.generationProvider || 'ACE Music Free Web Generator').trim().slice(0, 100);
  const generationTermsUrl = (params.generationTermsUrl || ACE_STEP_FREE_PROVIDER.termsUrl || 'https://acemusic.ai/terms').trim();
  const now = new Date().toISOString();

  return {
    id: params.id,
    mediaBlobId: params.mediaBlobId,
    title,
    artist: `${generationModel} · External Free Import`,
    fileName: safeFileName,
    mimeType: params.mimeType,
    sizeBytes: params.sizeBytes,
    durationSec: params.durationSec,
    sampleRate: params.sampleRate,
    channels: params.channels,
    createdAt: now,
    source: 'ai-imported',
    originLabel: `${generationModel} (External Free Import)`,
    generationModel,
    generationDate,
    generationProvider,
    generationTermsUrl,
    commercialAuthorised: params.commercialAuthorised,
    privateLocalOnly: true,
    userRightsConfirmed: params.userRightsConfirmed,
    userRightsConfirmedAt: params.userRightsConfirmed ? now : undefined,
    licence: buildAiImportedLicence({
      assetId: params.id,
      title,
      generationModel,
      generationDate,
      provider: generationProvider,
      termsUrl: generationTermsUrl,
      commercialAuthorised: params.commercialAuthorised,
      userRightsConfirmed: params.userRightsConfirmed,
    }),
    notes: params.notes?.trim().slice(0, 300),
  };
}
