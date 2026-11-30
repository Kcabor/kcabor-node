import { ApiConnectionError, AuthenticationError } from './errors.js';
import type { FetchLike } from './transport.js';

export const AUTHORIZE_URL = 'https://partners.kcabor.com/oauth/authorize';
export const TOKEN_BASE_URL = 'https://api.kcabor.com';

export type CustomerScope = 'profile:read' | 'addresses:read' | 'catalogue:read' | 'orders:read' | 'orders:write' | 'wallet:pay';

export interface TokenResponse {
  access_token: string;
  token_type: string;
  expires_in: number;
  refresh_token?: string;
  scope?: string;
  [key: string]: unknown;
}

function base64Url(bytes: Uint8Array): string {
  let binary = '';
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function random(size: number): Uint8Array {
  const bytes = new Uint8Array(size);
  globalThis.crypto.getRandomValues(bytes);
  return bytes;
}

/** PKCE S256 (Kcabor refuses "plain"). */
export async function pkceChallenge(verifier: string): Promise<string> {
  const digest = await globalThis.crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
  return base64Url(new Uint8Array(digest));
}

export async function generatePkce(): Promise<{ verifier: string; challenge: string }> {
  const verifier = base64Url(random(48));
  return { verifier, challenge: await pkceChallenge(verifier) };
}

export function generateState(): string {
  return base64Url(random(24));
}

export interface OAuthOptions {
  clientSecret?: string;
  authorizeUrl?: string;
  tokenBaseUrl?: string;
  fetch?: FetchLike;
}

/**
 * Authorization code + PKCE for the Customer Ordering API.
 * Refresh tokens rotate: store the new one every time. Replaying a used refresh token revokes the grant.
 */
export class OAuth {
  private readonly fetchImpl: FetchLike;

  constructor(private readonly clientId: string, private readonly redirectUri: string, private readonly options: OAuthOptions = {}) {
    this.fetchImpl = options.fetch ?? (globalThis.fetch as FetchLike);
  }

  authorizationUrl(params: { scopes: CustomerScope[] | string[]; state: string; codeChallenge: string }): string {
    const query = new URLSearchParams({
      response_type: 'code',
      client_id: this.clientId,
      redirect_uri: this.redirectUri,
      scope: params.scopes.join(' '),
      state: params.state,
      code_challenge: params.codeChallenge,
      code_challenge_method: 'S256',
    });
    return `${this.options.authorizeUrl ?? AUTHORIZE_URL}?${query.toString()}`;
  }

  exchangeCode(code: string, codeVerifier: string): Promise<TokenResponse> {
    return this.token({ grant_type: 'authorization_code', code, redirect_uri: this.redirectUri, code_verifier: codeVerifier });
  }

  refresh(refreshToken: string, scopes?: string[]): Promise<TokenResponse> {
    const params: Record<string, string> = { grant_type: 'refresh_token', refresh_token: refreshToken };
    if (scopes) params.scope = scopes.join(' ');
    return this.token(params);
  }

  async revoke(token: string): Promise<void> {
    await this.post('/oauth/revoke', { token });
  }

  private async token(params: Record<string, string>): Promise<TokenResponse> {
    const { status, body } = await this.post('/oauth/token', params);
    if (status >= 400 || typeof body.access_token !== 'string') {
      const error = body.error && typeof body.error === 'object' ? (body.error as Record<string, string>) : {};
      const code = typeof body.error === 'string' ? body.error : (error.code ?? 'invalid_grant');
      throw new AuthenticationError(String(body.error_description ?? error.message ?? 'The token request was refused.'), {
        type: 'authentication_error', code, status, requestId: error.request_id ?? null, error: body as Record<string, unknown>,
      });
    }
    return body as TokenResponse;
  }

  private async post(path: string, params: Record<string, string>): Promise<{ status: number; body: Record<string, unknown> }> {
    const form = new URLSearchParams({ ...params, client_id: this.clientId });
    if (this.options.clientSecret) form.set('client_secret', this.options.clientSecret);
    let response: Response;
    try {
      response = await this.fetchImpl(`${(this.options.tokenBaseUrl ?? TOKEN_BASE_URL).replace(/\/+$/, '')}${path}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
        body: form.toString(),
      });
    } catch (error) {
      throw new ApiConnectionError(`Could not reach the Kcabor OAuth server: ${(error as Error)?.message ?? error}`, { cause: error });
    }
    const text = await response.text();
    let body: Record<string, unknown> = {};
    try {
      body = text ? JSON.parse(text) : {};
    } catch {
      body = {};
    }
    return { status: response.status, body };
  }
}

export const CONNECT_AUTHORIZE_URL = 'https://partners.kcabor.com/connect/authorize';

export interface ConnectAuthorizeParams {
  /** Your platform's business id (biz_...). */
  platform: string;
  redirectUri: string;
  scopes: string[];
  state: string;
  /** From generatePkce(): the S256 challenge. */
  codeChallenge: string;
  /** "test" is for members of your own team. Default live. */
  environment?: 'test' | 'live';
  /** Default https://partners.kcabor.com/connect/authorize. */
  authorizeUrl?: string;
}

/** The "Connect with Kcabor" consent URL. Keep the PKCE verifier and state in the merchant's session, then call connect.exchangeCode(). */
export function connectAuthorizeUrl(params: ConnectAuthorizeParams): string {
  const query = new URLSearchParams({
    platform: params.platform,
    redirect_uri: params.redirectUri,
    response_type: 'code',
    scope: params.scopes.join(' '),
    state: params.state,
    code_challenge: params.codeChallenge,
    code_challenge_method: 'S256',
  });
  if (params.environment === 'test') query.set('environment', 'test');
  return `${params.authorizeUrl ?? CONNECT_AUTHORIZE_URL}?${query.toString()}`;
}
