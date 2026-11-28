import { describe, expect, it, vi } from 'vitest';
import {
  ApiConnectionError, AuthenticationError, BillingError, IdempotencyError, InvalidRequestError, Kcabor, KcaborCustomer,
  RateLimitError,
} from '../src/index.js';

type Call = { url: string; init: RequestInit };

function mockFetch(responses: Array<Response | Error>) {
  const calls: Call[] = [];
  const fetch = vi.fn(async (url: string, init: RequestInit) => {
    calls.push({ url, init });
    const next = responses.shift();
    if (!next) throw new Error('No more mocked responses');
    if (next instanceof Error) throw next;
    return next;
  });
  return { fetch, calls };
}

const json = (status: number, body: unknown, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', ...headers } });

const header = (call: Call, name: string) => (call.init.headers as Record<string, string>)[name];

function client(responses: Array<Response | Error>, key = 'kc_test_sk_abc') {
  const mock = mockFetch(responses);
  const sleeps: number[] = [];
  const kcabor = new Kcabor(key, { fetch: mock.fetch, sleep: async (ms) => { sleeps.push(ms); } });
  return { kcabor, sleeps, ...mock };
}

describe('Kcabor client', () => {
  it('detects the environment from the key prefix', () => {
    expect(client([]).kcabor.environment).toBe('test');
    expect(client([], 'kc_live_sk_abc').kcabor.isTest).toBe(false);
    expect(() => new Kcabor('sk_nope')).toThrow();
  });

  it('creates a quote with auth, JSON and an automatic Idempotency-Key', async () => {
    const { kcabor, calls } = client([json(201, { data: { id: 'quo_1', object: 'delivery_quote', total: 250000 }, meta: { request_id: 'req_1' } })]);

    const quote = await kcabor.deliveryQuotes.create({ pickup: { address: 'Victoria Island' }, dropoffs: [{ address: 'Lekki' }] });

    expect(quote.id).toBe('quo_1');
    expect(quote.total).toBe(250000);
    expect(quote.lastResponse?.requestId).toBe('req_1');
    expect(calls[0]!.url).toBe('https://api.kcabor.com/v1/delivery-quotes');
    expect(calls[0]!.init.method).toBe('POST');
    expect(header(calls[0]!, 'Authorization')).toBe('Bearer kc_test_sk_abc');
    expect(header(calls[0]!, 'Idempotency-Key')).toMatch(/^[0-9a-f-]{36}$/);
    expect(JSON.parse(String(calls[0]!.init.body)).dropoffs[0].address).toBe('Lekki');
    expect(JSON.stringify(quote)).not.toContain('lastResponse');
  });

  it('reuses the same Idempotency-Key across retries and honours a caller key', async () => {
    const { kcabor, calls } = client([
      json(503, { error: { type: 'api_error', code: 'internal_error' } }),
      json(201, { data: { id: 'del_1' } }),
      json(500, { error: { type: 'api_error' } }),
      json(201, { data: { id: 'del_2' } }),
    ]);

    await kcabor.deliveries.create({ quote_id: 'quo_1' }, { idempotencyKey: 'order-1' });
    await kcabor.deliveries.create({ quote_id: 'quo_2' });

    expect(header(calls[0]!, 'Idempotency-Key')).toBe('order-1');
    expect(header(calls[1]!, 'Idempotency-Key')).toBe('order-1');
    expect(header(calls[2]!, 'Idempotency-Key')).toBe(header(calls[3]!, 'Idempotency-Key'));
  });

  it('sends no Idempotency-Key on GET and drops empty query values', async () => {
    const { kcabor, calls } = client([json(200, { data: [], meta: { has_more: false, next_cursor: null } })]);

    await kcabor.deliveries.list({ limit: 5, status: 'delivered', reference: undefined });

    expect(header(calls[0]!, 'Idempotency-Key')).toBeUndefined();
    expect(calls[0]!.url).toBe('https://api.kcabor.com/v1/deliveries?limit=5&status=delivered');
  });

  it('honours Retry-After on 429 and throws RateLimitError when retries run out', async () => {
    const limited = () => json(429, { error: { type: 'rate_limit_error', code: 'rate_limited', message: 'Slow down', request_id: 'req_9' } }, { 'Retry-After': '2' });
    const { kcabor, sleeps, calls } = client([limited(), limited(), limited()]);

    const error = await kcabor.account.ping().catch((e) => e);

    expect(error).toBeInstanceOf(RateLimitError);
    expect(error.code).toBe('rate_limited');
    expect(error.requestId).toBe('req_9');
    expect(error.retryAfter).toBe(2);
    expect(sleeps).toEqual([2000, 2000]);
    expect(calls).toHaveLength(3);
  });

  it('does not retry 4xx and exposes the error envelope', async () => {
    const { kcabor, calls } = client([json(422, { error: { type: 'invalid_request_error', code: 'address_out_of_coverage', message: 'Out of coverage', param: 'dropoffs.0.address', request_id: 'req_2' } })]);

    const error = await kcabor.deliveryQuotes.create({ pickup: { address: 'x' }, dropoffs: [{ address: 'y' }] }).catch((e) => e);

    expect(error).toBeInstanceOf(InvalidRequestError);
    expect(error.param).toBe('dropoffs.0.address');
    expect(error.status).toBe(422);
    expect(calls).toHaveLength(1);
  });

  it.each([
    ['authentication_error', 401, AuthenticationError],
    ['billing_error', 402, BillingError],
    ['idempotency_error', 409, IdempotencyError],
  ] as const)('maps %s to its error class', async (type, status, ErrorClass) => {
    const { kcabor } = client([json(status, { error: { type, code: 'x', message: 'm' } })]);
    await expect(kcabor.account.me()).rejects.toBeInstanceOf(ErrorClass);
  });

  it('retries network errors then throws ApiConnectionError', async () => {
    const { kcabor, calls } = client([new TypeError('fetch failed'), new TypeError('fetch failed'), new TypeError('fetch failed')]);
    await expect(kcabor.account.ping()).rejects.toBeInstanceOf(ApiConnectionError);
    expect(calls).toHaveLength(3);
  });

  it('auto-paginates with starting_after', async () => {
    const { kcabor, calls } = client([
      json(200, { data: [{ id: 'del_3' }, { id: 'del_2' }], meta: { has_more: true, next_cursor: 'del_2' } }),
      json(200, { data: [{ id: 'del_1' }], meta: { has_more: false, next_cursor: null } }),
    ]);

    const page = await kcabor.deliveries.list({ limit: 2 });
    const ids: string[] = [];
    for await (const delivery of page.autoPagingIterator()) ids.push(delivery.id);

    expect(ids).toEqual(['del_3', 'del_2', 'del_1']);
    expect(calls[1]!.url).toBe('https://api.kcabor.com/v1/deliveries?limit=2&starting_after=del_2');
  });

  it('url-encodes path ids and builds merchant and sandbox paths', async () => {
    const { kcabor, calls } = client([json(200, { data: { id: 'x' } }), json(200, { data: { id: 'y' } }), json(200, { data: { id: 'z' } })]);

    await kcabor.deliveries.cancel('del_1/../x');
    await kcabor.storeOrders.accept('42', 'ord_1', { prep_minutes: 15 });
    await kcabor.sandbox.advanceDelivery('del_1', { status: 'picked_up' });

    expect(calls[0]!.url).toBe('https://api.kcabor.com/v1/deliveries/del_1%2F..%2Fx/cancel');
    expect(calls[1]!.url).toBe('https://api.kcabor.com/v1/stores/42/orders/ord_1/accept');
    expect(calls[2]!.url).toBe('https://api.kcabor.com/v1/sandbox/deliveries/del_1/advance');
  });

  it('customer client sends the OAuth access token to /v1/customer', async () => {
    const mock = mockFetch([json(200, { data: { id: 'cus_1' } })]);
    const customer = new KcaborCustomer('kc_live_oat_xyz', { fetch: mock.fetch });

    await customer.customer.profile();

    expect(customer.environment).toBe('live');
    expect(mock.calls[0]!.url).toBe('https://api.kcabor.com/v1/customer/profile');
    expect(header(mock.calls[0]!, 'Authorization')).toBe('Bearer kc_live_oat_xyz');
  });
});
