import type { AudioAsset } from '../../types/soundStudio';
import type { AudioCategory, AudioSearchResult } from '../contracts/audio.types';
import type {
  AudioProvider,
  AudioProviderSearchOutcome,
  AudioProviderStatus,
  AudioSearchRequest,
} from '../contracts/provider.types';
import { buildStandardAudioLicence, evaluateAudioRights } from '../services/audio-rights.service';

export function mapUserAssetToSearchResult(asset: AudioAsset): AudioSearchResult {
  const prov = asset.provenance;
  const licence = buildStandardAudioLicence({
    identifier: prov?.licenceCode || (asset.userRightsConfirmed ? 'user-declared' : 'unknown'),
    name: prov?.licenceName || asset.licence?.licenceName || 'My Audio (Local Device)',
    url: prov?.licenceUrl || asset.licence?.licenceUrl,
    creator: prov?.creator || asset.artist || 'My Recording',
    title: asset.title,
    sourceLabel: prov?.providerLabel || 'My Audio (This Device)',
    sourceUrl: prov?.sourcePageUrl,
  });
  const decision = evaluateAudioRights(licence, {
    userRightsConfirmed: asset.userRightsConfirmed,
  });
  const ext = (asset.fileName.split('.').pop() || '').toLowerCase();

  return {
    id: asset.id,
    providerId: 'local',
    providerLabel: prov ? `Saved (${prov.providerLabel})` : 'My Audio',
    title: asset.title,
    creator: asset.artist || 'My Recording',
    durationSeconds: asset.durationSec,
    category: (asset.category as AudioCategory) || 'my-audio',
    tags: asset.tags || [],
    format: ext || undefined,
    mimeType: asset.mimeType,
    sourceUrl: prov?.sourcePageUrl,
    mediaBlobId: asset.mediaBlobId,
    licence,
    rights: decision.rights,
    rightsStatus: decision.rightsStatus,
    downloadable: true,
    downloadMethod: 'local-only',
    exportEligible: decision.canExport,
    requiresManualReview: decision.requiresManualReview,
    warnings: decision.warnings,
    blockingReasons: decision.blockingReasons,
  };
}

export class LocalLibraryProvider implements AudioProvider {
  readonly id = 'local' as const;
  readonly name = 'My Audio (This Device)';
  private enabled = true;
  private getAssets: () => AudioAsset[];

  constructor(getAssets: () => AudioAsset[]) {
    this.getAssets = getAssets;
  }

  isEnabled(): boolean {
    return this.enabled;
  }

  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
  }

  getStatus(): AudioProviderStatus {
    const count = this.getAssets().length;
    return {
      providerId: 'local',
      name: this.name,
      enabled: this.enabled,
      state: this.enabled ? 'available' : 'disabled',
      mode: 'local',
      message: `${count} personal audio file${count === 1 ? '' : 's'} stored privately on this device.`,
    };
  }

  async search(request: AudioSearchRequest): Promise<AudioProviderSearchOutcome> {
    if (!this.enabled) {
      return { providerId: 'local', status: 'disabled', results: [] };
    }
    const q = (request.query || '').trim().toLowerCase();
    const assets = this.getAssets();
    const results = assets
      .map(mapUserAssetToSearchResult)
      .filter(item => {
        if (request.category && request.category !== 'my-audio' && request.category !== 'featured') {
          if (item.category !== request.category) return false;
        }
        if (!q) return true;
        const hay = `${item.title} ${item.creator} ${item.category} ${item.tags.join(' ')} ${item.format || ''}`.toLowerCase();
        return hay.includes(q);
      });

    return {
      providerId: 'local',
      status: 'available',
      results,
      totalCount: results.length,
      cached: false,
    };
  }

  async getById(id: string): Promise<AudioSearchResult | null> {
    const found = this.getAssets().find(a => a.id === id);
    return found ? mapUserAssetToSearchResult(found) : null;
  }
}
