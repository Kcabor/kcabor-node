import { describe, expect, it, vi } from 'vitest';
import {
  ConnectAccountError, InvalidRequestError, Kcabor, PermissionError, VERSION, connectAuthorizeUrl, constructEvent, generateTestHeader,
  generatePkce,
} from '../src/index.js';

type Call = { url: string; init: RequestInit };

function mockFetch(responses: Response[]) {
  const calls: Call[] = [];
  const fetch = vi.fn(async (url: string, init: RequestInit) => {
    calls.push({ url, init });
    const next = responses.shift();
    if (!next) throw new Error('No more mocked responses');
    return next;
  });
  return { fetch, calls };
}

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

const header = (call: Call, name: string) => (call.init.headers as Record<string, string>)[name];

function client(responses: Response[], options: Record<string, unknown> = {}) {
  const mock = mockFetch(responses);
  const kcabor = new Kcabor('kc_test_sk_abc', { fetch: mock.fetch, maxRetries: 0, sleep: async () => {}, ...options });
  return { kcabor, ...mock };
}

describe('Kcabor Connect', () => {
  it('is version 1.1.0', () => {
    expect(VERSION).toBe('1.1.0');
  });

  it('forAccount sends Kcabor-Account and leaves the original client alone', async () => {
    const { kcabor, calls } = client([json(200, { data: [] }), json(200, { data: [] })]);

    await kcabor.forAccount('acct_01jf8x').stores.list();
    await kcabor.stores.list();

    expect(header(calls[0]!, 'Kcabor-Account')).toBe('acct_01jf8x');
    expect(header(calls[1]!, 'Kcabor-Account')).toBeUndefined();
  });

  it('accepts the client option and a per-request override, and null removes the header', async () => {
    const { kcabor, calls } = client([json(200, { data: { id: 's1' } }), json(200, { data: { id: 's1' } }), json(200, { data: { id: 's1' } })], { kcaborAccount: 'acct_one' });

    await kcabor.stores.retrieve('s1');
    await kcabor.stores.retrieve('s1', { kcaborAccount: 'acct_two' });
    await kcabor.stores.retrieve('s1', { kcaborAccount: null });

    expect(header(calls[0]!, 'Kcabor-Account')).toBe('acct_one');
    expect(header(calls[1]!, 'Kcabor-Account')).toBe('acct_two');
    expect(header(calls[2]!, 'Kcabor-Account')).toBeUndefined();
  });

  it('keeps the account on later pages and on writes', async () => {
    const { kcabor, calls } = client([
      json(200, { data: [{ id: 'o1' }], meta: { has_more: true, next_cursor: 'o1' } }),
      json(200, { data: [{ id: 'o2' }], meta: { has_more: false } }),
      json(200, { data: { id: 'o1' } }),
    ]);

    const page = await kcabor.storeOrders.list('s1', {}, { kcaborAccount: 'acct_one' });
    await page.nextPage();
    await kcabor.storeOrders.accept('s1', 'o1', {}, { kcaborAccount: 'acct_one' });

    expect(calls.map((c) => header(c, 'Kcabor-Account'))).toEqual(['acct_one', 'acct_one', 'acct_one']);
    expect(calls[1]!.url).toContain('starting_after=o1');
  });

  it('refuses a value that is not an account id', () => {
    const { kcabor } = client([]);
    expect(() => kcabor.forAccount('biz_123')).toThrow(/acct_/);
  });

  it('creates a connected account without the header and with an Idempotency-Key', async () => {
    const { kcabor, calls } = client([json(201, { data: { id: 'acct_1', object: 'connected_account', status: 'pending', requirements: { currently_due: ['kyc.identity'], eventually_due: [], past_due: [], pending_verification: [], disabled_reason: null } } })]);

    const account = await kcabor.forAccount('acct_other').connectedAccounts.create({ requested_scopes: ['stores:read', 'orders:read'], platform_reference: 'shop-1' });

    expect(calls[0]!.url).toBe('https://api.kcabor.com/v1/connected-accounts');
    expect(header(calls[0]!, 'Kcabor-Account')).toBeUndefined();
    expect(header(calls[0]!, 'Idempotency-Key')).toBeTruthy();
    expect(JSON.parse(String(calls[0]!.init.body))).toEqual({ requested_scopes: ['stores:read', 'orders:read'], platform_reference: 'shop-1' });
    expect(account.status).toBe('pending');
    expect(account.requirements.currently_due).toEqual(['kyc.identity']);
  });

  it('retrieves, lists, updates and deauthorizes', async () => {
    const { kcabor, calls } = client([
      json(200, { data: { id: 'acct_1' } }),
      json(200, { data: [{ id: 'acct_1' }], meta: { has_more: false } }),
      json(200, { data: { id: 'acct_1' } }),
      json(200, { data: { id: 'acct_1', status: 'deauthorized' } }),
    ]);

    await kcabor.connectedAccounts.retrieve('acct_1');
    await kcabor.connectedAccounts.list({ status: 'active', limit: 5 });
    await kcabor.connectedAccounts.update('acct_1', { metadata: { plan: 'pro' } });
    const gone = await kcabor.connectedAccounts.deauthorize('acct_1', { reason: 'Closed shop' });

    expect(calls.map((c) => `${c.init.method} ${new URL(c.url).pathname}`)).toEqual([
      'GET /v1/connected-accounts/acct_1', 'GET /v1/connected-accounts', 'PATCH /v1/connected-accounts/acct_1', 'POST /v1/connected-accounts/acct_1/deauthorize',
    ]);
    expect(calls[1]!.url).toContain('status=active');
    expect(gone.status).toBe('deauthorized');
  });

  it('mints onboarding links without an Idempotency-Key', async () => {
    const { kcabor, calls } = client([json(201, { data: { object: 'onboarding_link', url: 'https://partners.kcabor.com/connect/onboarding/abc' } })]);

    const link = await kcabor.connectedAccounts.createOnboardingLink('acct_1', { return_url: 'https://app.example.com/done', refresh_url: 'https://app.example.com/again' });

    expect(new URL(calls[0]!.url).pathname).toBe('/v1/connected-accounts/acct_1/onboarding-links');
    expect(header(calls[0]!, 'Idempotency-Key')).toBeUndefined();
    expect(link.url).toContain('/connect/onboarding/');
  });

  it('exchanges a Connect with Kcabor code', async () => {
    const { kcabor, calls } = client([json(200, { data: { id: 'acct_9', object: 'connected_account' } })]);

    const account = await kcabor.connect.exchangeCode({ code: 'c', code_verifier: 'v', redirect_uri: 'https://app.example.com/cb' });

    expect(new URL(calls[0]!.url).pathname).toBe('/v1/connect/oauth/token');
    expect(account.id).toBe('acct_9');
  });

  it('builds the authorize URL with PKCE S256', async () => {
    const { challenge } = await generatePkce();
    const url = new URL(connectAuthorizeUrl({ platform: 'biz_abc1234567', redirectUri: 'https://app.example.com/cb', scopes: ['stores:read', 'orders:read'], state: 'xyz', codeChallenge: challenge, environment: 'test' }));

    expect(url.pathname).toBe('/connect/authorize');
    expect(url.searchParams.get('scope')).toBe('stores:read orders:read');
    expect(url.searchParams.get('code_challenge_method')).toBe('S256');
    expect(url.searchParams.get('environment')).toBe('test');
    expect(url.searchParams.get('code_challenge')).toHaveLength(43);
  });

  it('has sandbox helpers for connected accounts', async () => {
    const { kcabor, calls } = client([json(200, { data: { id: 'acct_1' } }), json(200, { data: {} }), json(200, { data: {} }), json(200, { data: {} })]);

    await kcabor.sandbox.advanceConnectedAccount('acct_1', { to: 'restricted', requirement: 'kyc.identity' });
    await kcabor.sandbox.deauthorizeConnectedAccountAsMerchant('acct_1');
    await kcabor.sandbox.approveConnectedAccountStore('acct_1', '12');
    await kcabor.sandbox.suspendConnectedAccountStore('acct_1', '12');

    expect(calls.map((c) => new URL(c.url).pathname)).toEqual([
      '/v1/sandbox/connected-accounts/acct_1/advance',
      '/v1/sandbox/connected-accounts/acct_1/deauthorize-as-merchant',
      '/v1/sandbox/connected-accounts/acct_1/stores/12/approve',
      '/v1/sandbox/connected-accounts/acct_1/stores/12/suspend',
    ]);
    expect(JSON.parse(String(calls[0]!.init.body))).toEqual({ to: 'restricted', requirement: 'kyc.identity' });
  });

  it('maps the new error codes to errors', async () => {
    const error = (type: string, code: string, status: number) => json(status, { error: { type, code, message: 'm', request_id: 'req_1' } });
    const { kcabor } = client([
      error('permission_error', 'account_not_active', 403),
      error('permission_error', 'scope_not_granted', 403),
      error('invalid_request_error', 'account_not_found', 404),
      error('invalid_request_error', 'account_header_not_allowed', 400),
      error('permission_error', 'delivery_managed_by_platform', 403),
    ]);
    const scoped = kcabor.forAccount('acct_1');

    for (const code of ['account_not_active', 'scope_not_granted']) {
      const e = await scoped.stores.list().catch((x) => x);
      expect(e).toBeInstanceOf(ConnectAccountError);
      expect(e).toBeInstanceOf(PermissionError);
      expect(e.code).toBe(code);
    }
    for (const code of ['account_not_found', 'account_header_not_allowed']) {
      const e = await scoped.stores.list().catch((x) => x);
      expect(e).toBeInstanceOf(InvalidRequestError);
      expect(e.code).toBe(code);
    }
    const managed = await scoped.deliveries.tip('del_1', { amount: 100 }).catch((x) => x);
    expect(managed).toBeInstanceOf(PermissionError);
    expect(managed).not.toBeInstanceOf(ConnectAccountError);
    expect(managed.code).toBe('delivery_managed_by_platform');
  });

  it('reads the new fields and the top-level account of a webhook event', async () => {
    const body = JSON.stringify({ id: 'evt_1', object: 'event', type: 'application_fee.paid', api_version: '2026-12-01', created_at: '2026-12-01T10:00:00Z', environment: 'test', account: 'acct_1', data: { object: { object: 'application_fee', amount: 5000, net: 5000 } } });
    const event = await constructEvent(body, await generateTestHeader(body, 'whsec_x'), 'whsec_x');

    expect(event.account).toBe('acct_1');
    expect(event.data.object).toMatchObject({ net: 5000 });
  });
});
