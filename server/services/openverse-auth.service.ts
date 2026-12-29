import { redactSensitiveValues } from '../middleware/audio-security.middleware.ts';

export interface OpenverseAuthStatus {
  authEnabled: boolean;
  credentialsConfigured: boolean;
  mode: 'anonymous' | 'oauth';
  tokenCached: boolean;
  tokenExpiresAt?: string;
  lastError?: string;
}

export interface OpenverseAuthConfig {
  authEnabled?: boolean;
  clientId?: string;
  clientSecret?: string;
  apiBase?: string;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
}

/**
 * Optional backend-only Openverse OAuth2 client_credentials token manager.
 * - Never exposes or logs client_secret or access_token.
 * - Falls back cleanly to anonymous mode when OPENVERSE_AUTH_ENABLED is false.
 * - Keeps authentication errors strictly separate from search failures.
 */
export class OpenverseAuthService {
  private readonly authEnabled: boolean;
  private readonly clientId: string;
  private readonly clientSecret: string;
  private readonly apiBase: string;
  private readonly timeoutMs: number;
  private readonly fetchImpl: typeof fetch;

  private cachedToken: string | null = null;
  private tokenExpiresAtMs = 0;
  private lastError: string | undefined;

  constructor(config?: OpenverseAuthConfig) {
    this.authEnabled =
      config?.authEnabled ?? String(process.env.OPENVERSE_AUTH_ENABLED || 'false').toLowerCase() === 'true';
    this.clientId = (config?.clientId ?? process.env.OPENVERSE_CLIENT_ID ?? '').trim();
    this.clientSecret = (config?.clientSecret ?? process.env.OPENVERSE_CLIENT_SECRET ?? '').trim();
    this.apiBase = (config?.apiBase ?? process.env.OPENVERSE_API_BASE ?? 'https://api.openverse.org/v1').replace(/\/+$/, '');
    this.timeoutMs = config?.timeoutMs ?? 8000;
    this.fetchImpl = config?.fetchImpl ?? fetch;
  }

  isOAuthActive(): boolean {
    return this.authEnabled && Boolean(this.clientId && this.clientSecret);
  }

  getStatus(): OpenverseAuthStatus {
    const credentialsConfigured = Boolean(this.clientId && this.clientSecret);
    const hasValidToken = Boolean(this.cachedToken && Date.now() < this.tokenExpiresAtMs - 60_000);
    return {
      authEnabled: this.authEnabled,
      credentialsConfigured,
      mode: this.isOAuthActive() ? 'oauth' : 'anonymous',
      tokenCached: hasValidToken,
      tokenExpiresAt: hasValidToken ? new Date(this.tokenExpiresAtMs).toISOString() : undefined,
      lastError: this.lastError,
    };
  }

  clearCachedToken(): void {
    this.cachedToken = null;
    this.tokenExpiresAtMs = 0;
  }

  async getAccessToken(): Promise<{ token: string | null; authError?: string }> {
    if (!this.authEnabled) {
      return { token: null };
    }
    if (!this.clientId || !this.clientSecret) {
      this.lastError = 'OPENVERSE_AUTH_ENABLED is true, but OPENVERSE_CLIENT_ID or OPENVERSE_CLIENT_SECRET is missing.';
      return { token: null, authError: this.lastError };
    }
    if (this.cachedToken && Date.now() < this.tokenExpiresAtMs - 60_000) {
      return { token: this.cachedToken };
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);
    try {
      const body = new URLSearchParams({
        grant_type: 'client_credentials',
        client_id: this.clientId,
        client_secret: this.clientSecret,
      });
      const response = await this.fetchImpl(`${this.apiBase}/auth_tokens/token/`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
          Accept: 'application/json',
        },
        body: body.toString(),
        signal: controller.signal,
      });

      if (!response.ok) {
        this.cachedToken = null;
        this.tokenExpiresAtMs = 0;
        const msg =
          response.status === 401 || response.status === 403
            ? `Openverse OAuth credentials were rejected (HTTP ${response.status}).`
            : `Openverse OAuth token request failed (HTTP ${response.status}).`;
        this.lastError = msg;
        return { token: null, authError: msg };
      }

      const payload = (await response.json()) as {
        access_token?: string;
        expires_in?: number;
      };
      if (!payload?.access_token || typeof payload.access_token !== 'string') {
        this.lastError = 'Openverse OAuth response did not include an access token.';
        return { token: null, authError: this.lastError };
      }

      const expiresInSec =
        Number.isFinite(Number(payload.expires_in)) && Number(payload.expires_in) > 120
          ? Number(payload.expires_in)
          : 3600;
      this.cachedToken = payload.access_token;
      this.tokenExpiresAtMs = Date.now() + expiresInSec * 1000;
      this.lastError = undefined;
      return { token: this.cachedToken };
    } catch (err) {
      const raw = err instanceof Error ? err.message : 'Openverse OAuth request failed.';
      this.lastError = redactSensitiveValues(raw, [this.clientId, this.clientSecret, this.cachedToken || undefined]);
      return { token: null, authError: this.lastError };
    } finally {
      clearTimeout(timer);
    }
  }
}
