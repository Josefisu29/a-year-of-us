import manifestJson from '../manifests/techspace-audio-manifest.json';
import type { AudioCategory, AudioSearchResult } from '../contracts/audio.types';
import type {
  AudioProvider,
  AudioProviderSearchOutcome,
  AudioProviderStatus,
  AudioSearchRequest,
} from '../contracts/provider.types';
import { buildStandardAudioLicence, evaluateAudioRights } from '../services/audio-rights.service';
import { hasSynthPreset } from '../../lib/sound/audioSynthEngine';

export interface TechSpaceManifestEntry {
  id: string;
  title: string;
  creator: string;
  category: AudioCategory;
  secondaryCategories?: AudioCategory[];
  collection: string;
  genre: string;
  moods: string[];
  tags: string[];
  description: string;
  delivery: 'synthesized-pcm-wav' | 'public-file';
  synthPresetId?: string;
  publicPath?: string;
  durationSeconds: number;
  format: string;
  mimeType: string;
  bpm?: number;
  licence: {
    identifier: string;
    name: string;
    category: 'owner-created';
    attributionRequired: boolean;
    attributionText?: string;
    summary: string;
  };
  rightsStatus: 'verified';
  exportEligible: boolean;
  featured?: boolean;
}

const RAW_ENTRIES = (manifestJson.assets || []) as TechSpaceManifestEntry[];

function mapManifestEntryToResult(entry: TechSpaceManifestEntry): AudioSearchResult | null {
  // Never expose an entry whose synthesis preset does not exist
  if (entry.delivery === 'synthesized-pcm-wav') {
    if (!entry.synthPresetId || !hasSynthPreset(entry.synthPresetId)) {
      return null;
    }
  }
  const licence = buildStandardAudioLicence({
    identifier: entry.licence.identifier,
    name: entry.licence.name,
    creator: entry.creator,
    title: entry.title,
    sourceLabel: 'The TechSpace Sound Library',
    attributionRequiredOverride: entry.licence.attributionRequired,
  });
  const decision = evaluateAudioRights(licence);

  return {
    id: entry.id,
    providerId: 'techspace',
    providerLabel: 'The TechSpace Library',
    title: entry.title,
    creator: entry.creator,
    durationSeconds: entry.durationSeconds,
    category: entry.category,
    tags: [...entry.tags, ...entry.moods, entry.genre.toLowerCase(), entry.collection.toLowerCase()],
    format: entry.format,
    mimeType: entry.mimeType,
    synthPresetId: entry.synthPresetId,
    streamUrl: entry.publicPath,
    previewUrl: entry.publicPath,
    licence,
    rights: decision.rights,
    rightsStatus: 'verified',
    downloadable: false,
    downloadMethod: 'local-only',
    exportEligible: entry.exportEligible && decision.canExport,
    requiresManualReview: false,
    warnings: [],
    blockingReasons: [],
  };
}

export const VERIFIED_TECHSPACE_CATALOGUE: AudioSearchResult[] = RAW_ENTRIES
  .map(mapManifestEntryToResult)
  .filter((item): item is AudioSearchResult => Boolean(item));

export class TechSpaceLibraryProvider implements AudioProvider {
  readonly id = 'techspace' as const;
  readonly name = 'The TechSpace Sound Library';
  private enabled = true;

  isEnabled(): boolean {
    return this.enabled;
  }

  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
  }

  getStatus(): AudioProviderStatus {
    return {
      providerId: 'techspace',
      name: this.name,
      enabled: this.enabled,
      state: this.enabled ? 'available' : 'disabled',
      mode: 'local',
      message: `${VERIFIED_TECHSPACE_CATALOGUE.length} verified first-party compositions & sound effects ready offline.`,
    };
  }

  async search(request: AudioSearchRequest): Promise<AudioProviderSearchOutcome> {
    if (!this.enabled) {
      return { providerId: 'techspace', status: 'disabled', results: [] };
    }
    const q = (request.query || '').trim().toLowerCase();
    const cat = request.category;

    const matched = VERIFIED_TECHSPACE_CATALOGUE.filter((item, idx) => {
      const raw = RAW_ENTRIES[idx];
      if (cat && cat !== 'featured') {
        const matchesCat =
          item.category === cat ||
          raw?.secondaryCategories?.includes(cat) ||
          (cat === 'music' && !item.id.startsWith('sfx-'));
        if (!matchesCat) return false;
      } else if (cat === 'featured' && !raw?.featured) {
        return false;
      }
      if (!q) return true;
      const hay = `${item.title} ${item.creator} ${item.category} ${item.tags.join(' ')} ${raw?.description || ''} ${raw?.collection || ''}`.toLowerCase();
      return hay.includes(q);
    });

    const page = Math.max(1, request.page || 1);
    const pageSize = Math.max(1, request.pageSize || 30);
    const start = (page - 1) * pageSize;

    return {
      providerId: 'techspace',
      status: 'available',
      results: matched.slice(start, start + pageSize),
      totalCount: matched.length,
      cached: false,
    };
  }

  async getById(id: string): Promise<AudioSearchResult | null> {
    return VERIFIED_TECHSPACE_CATALOGUE.find(item => item.id === id) || null;
  }
}
