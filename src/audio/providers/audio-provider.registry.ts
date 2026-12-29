import type { AudioProviderId } from '../contracts/audio.types';
import type { AudioProvider, AudioProviderStatus } from '../contracts/provider.types';

export class AudioProviderRegistry {
  private readonly providers = new Map<AudioProviderId, AudioProvider>();

  register(provider: AudioProvider): void {
    this.providers.set(provider.id, provider);
  }

  get(id: AudioProviderId): AudioProvider | undefined {
    return this.providers.get(id);
  }

  list(): AudioProvider[] {
    return Array.from(this.providers.values());
  }

  listEnabled(filterIds?: AudioProviderId[]): AudioProvider[] {
    const all = this.list().filter(p => p.isEnabled());
    if (!filterIds || filterIds.length === 0) return all;
    return all.filter(p => filterIds.includes(p.id));
  }

  setEnabled(id: AudioProviderId, enabled: boolean): void {
    const provider = this.providers.get(id);
    if (provider) provider.setEnabled(enabled);
  }

  getAllStatuses(): AudioProviderStatus[] {
    return this.list().map(p => p.getStatus());
  }
}
