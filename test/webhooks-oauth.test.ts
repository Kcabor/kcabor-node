import { createHmac } from 'node:crypto';
import { describe, expect, it, vi } from 'vitest';
import {
  AuthenticationError, OAuth, SignatureVerificationError, constructEvent, generatePkce, generateTestHeader, isValidSignature,
  pkceChallenge,
} from '../src/index.js';

const SECRET = 'whsec_test_secret';
const BODY = '{"id":"evt_1","object":"event","type":"delivery.delivered","data":{"object":{"id":"del_1","status":"delivered"}}}';
const NOW = 1764581400;

describe('webhooks', () => {
  it('accepts a signature made the way the Kcabor server signs', async () => {
    const v1 = createHmac('sha256', SECRET).update(`${NOW}.${BODY}`).digest('hex');
    const event = await constructEvent(BODY, `t=${NOW},v1=${v1}`, SECRET, { now: NOW + 5 });
    expect(event.type).toBe('delivery.delivered');
    expect(event.data.object).toMatchObject({ id: 'del_1' });
  });

  it('accepts raw bytes and any matching v1', async () => {
    const good = await generateTestHeader(BODY, SECRET, NOW);
    const header = `t=${NOW},v1=${'0'.repeat(64)},${good.split(',')[1]}`;
    expect(await isValidSignature(new TextEncoder().encode(BODY), header, SECRET, { now: NOW })).toBe(true);
  });

  it('rejects a tampered body, a wrong secret, an old timestamp and a malformed header', async () => {
    const header = await generateTestHeader(BODY, SECRET, NOW);
    await expect(constructEvent(BODY.replace('delivered', 'cancelled'), header, SECRET, { now: NOW })).rejects.toBeInstanceOf(SignatureVerificationError);
    expect(await isValidSignature(BODY, header, 'whsec_other', { now: NOW })).toBe(false);
    expect(await isValidSignature(BODY, header, SECRET, { now: NOW + 301 })).toBe(false);
    expect(await isValidSignature(BODY, header, SECRET, { now: NOW + 301, tolerance: 0 })).toBe(true);
    expect(await isValidSignature(BODY, 'nonsense', SECRET, { now: NOW })).toBe(false);
    expect(await isValidSignature(BODY, undefined, SECRET, { now: NOW })).toBe(false);
  });
});

describe('oauth', () => {
  it('computes the RFC 7636 S256 test vector', async () => {
    expect(await pkceChallenge('dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk')).toBe('E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM');
    const pkce = await generatePkce();
    expect(pkce.verifier).toMatch(/^[A-Za-z0-9_-]{43,128}$/);
    expect(pkce.challenge).toBe(await pkceChallenge(pkce.verifier));
  });

  it('builds the authorize URL and exchanges a code', async () => {
    const calls: Array<{ url: string; init: RequestInit }> = [];
    const fetch = vi.fn(async (url: string, init: RequestInit) => {
      calls.push({ url, init });
      return calls.length === 1
        ? new Response(JSON.stringify({ access_token: 'kc_test_oat_1', refresh_token: 'kc_test_ort_1', token_type: 'Bearer', expires_in: 3600 }), { status: 200 })
        : new Response(JSON.stringify({ error: 'invalid_grant', error_description: 'Code already used.' }), { status: 400 });
    });
    const oauth = new OAuth('kc_test_cli_1', 'https://app.example.com/callback', { fetch });

    const url = new URL(oauth.authorizationUrl({ scopes: ['orders:read', 'orders:write'], state: 's1', codeChallenge: 'abc' }));
    expect(url.origin + url.pathname).toBe('https://partners.kcabor.com/oauth/authorize');
    expect(url.searchParams.get('code_challenge_method')).toBe('S256');
    expect(url.searchParams.get('scope')).toBe('orders:read orders:write');

    const tokens = await oauth.exchangeCode('kc_oac_1', 'verifier');
    expect(tokens.access_token).toBe('kc_test_oat_1');
    expect(calls[0]!.url).toBe('https://api.kcabor.com/oauth/token');
    const form = new URLSearchParams(String(calls[0]!.init.body));
    expect(Object.fromEntries(form)).toEqual({ grant_type: 'authorization_code', code: 'kc_oac_1', redirect_uri: 'https://app.example.com/callback', code_verifier: 'verifier', client_id: 'kc_test_cli_1' });

    const error = await oauth.exchangeCode('kc_oac_1', 'verifier').catch((e) => e);
    expect(error).toBeInstanceOf(AuthenticationError);
    expect(error.code).toBe('invalid_grant');
  });
});
