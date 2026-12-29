import type { AudioCategory, AudioProviderId, AudioSearchResult } from './audio.types';

export type AudioProviderHealthState =
  | 'available'
  | 'disabled'
  | 'not-configured'
  | 'rate-limited'
  | 'auth-error'
  | 'degraded'
  | 'unavailable';

export interface AudioProviderStatus {
  providerId: AudioProviderId;
  name: string;
  enabled: boolean;
  state: AudioProviderHealthState;
  mode: 'local' | 'anonymous' | 'oauth';
  message: string;
  attributionNotice?: string;
  lastCheckedAt?: string;
}

export interface AudioSearchRequest {
  query: string;
  page?: number;
  pageSize?: number;
  category?: AudioCategory;
  providers?: AudioProviderId[];
  licenceFilter?: 'all' | 'cc0-pd' | 'cc-by' | 'commercial-safe';
  creatorFilter?: string;
  signal?: AbortSignal;
}

export interface AudioProviderSearchOutcome {
  providerId: AudioProviderId;
  status: AudioProviderHealthState;
  results: AudioSearchResult[];
  totalCount?: number;
  cached?: boolean;
  error?: string;
}

export interface AudioProvider {
  readonly id: AudioProviderId;
  readonly name: string;

  isEnabled(): boolean;
  setEnabled(enabled: boolean): void;
  getStatus(): AudioProviderStatus;
  search(request: AudioSearchRequest): Promise<AudioProviderSearchOutcome>;
  getById?(id: string, signal?: AbortSignal): Promise<AudioSearchResult | null>;
}

export interface UniversalSearchAggregateResult {
  query: string;
  results: AudioSearchResult[];
  providerOutcomes: AudioProviderSearchOutcome[];
  timestamp: string;
}
