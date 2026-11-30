import { Page } from './pagination.js';
import type { Query, RequestOptions, Transport } from './transport.js';
import type {
  ConnectedAccount, CreateConnectedAccountParams, CreateDeliveryParams, Delivery, DeliveryQuote, DeliveryQuoteParams, KcaborObject, ListParams, Meta, OnboardingLink, Params, UpdateConnectedAccountParams,
} from './types.js';

export interface ResponseInfo {
  requestId: string | null;
  status: number;
  headers: Record<string, string>;
}

/** Objects returned by the SDK carry a non-enumerable `lastResponse` (request id, status, headers). */
export type WithResponse<T> = T & { readonly lastResponse?: ResponseInfo };

type Obj = KcaborObject;

const enc = encodeURIComponent;

/**
 * Every method of the store, catalogue, order, delivery, quote, billing, event, account and sandbox resources
 * takes a last `opts` argument. Platforms pass `{ kcaborAccount: 'acct_...' }` to act for one connected account on that request.
 */
export abstract class Resource {
  constructor(protected readonly transport: Transport) {}

  protected async call<T>(method: string, path: string, body?: unknown, opts?: RequestOptions, query?: Query): Promise<WithResponse<T>> {
    const res = await this.transport.request<{ data?: T; meta?: Meta }>(method, path, query, body, opts);
    const data = (res.body?.data ?? res.body) as T;
    if (data && typeof data === 'object') {
      Object.defineProperty(data, 'lastResponse', {
        value: { requestId: (res.body?.meta?.request_id as string | undefined) ?? res.headers['x-request-id'] ?? null, status: res.status, headers: res.headers },
        enumerable: false,
      });
    }
    return data as WithResponse<T>;
  }

  protected get<T = Obj>(path: string, query?: Query, opts?: RequestOptions): Promise<WithResponse<T>> {
    return this.call<T>('GET', path, undefined, opts, query);
  }

  protected post<T = Obj>(path: string, body: unknown = {}, opts?: RequestOptions): Promise<WithResponse<T>> {
    return this.call<T>('POST', path, body, opts);
  }

  protected patch<T = Obj>(path: string, body: unknown, opts?: RequestOptions): Promise<WithResponse<T>> {
    return this.call<T>('PATCH', path, body, opts);
  }

  protected put<T = Obj>(path: string, body: unknown, opts?: RequestOptions): Promise<WithResponse<T>> {
    return this.call<T>('PUT', path, body, opts);
  }

  protected del<T = Obj>(path: string, opts?: RequestOptions): Promise<WithResponse<T>> {
    return this.call<T>('DELETE', path, undefined, opts);
  }

  protected async page<T = Obj>(path: string, params: ListParams = {}, opts?: RequestOptions): Promise<Page<T>> {
    const res = await this.transport.request<{ data?: T[]; meta?: Meta }>('GET', path, params, undefined, opts);
    const data = Array.isArray(res.body?.data) ? res.body.data : [];
    return new Page<T>(data, res.body?.meta ?? {}, (next) => this.page<T>(path, next, opts), params);
  }
}

export class Account extends Resource {
  ping(opts?: RequestOptions) { return this.get('ping', undefined, opts); }
  me(opts?: RequestOptions) { return this.get('me', undefined, opts); }
}

export class DeliveryQuotes extends Resource {
  create(params: DeliveryQuoteParams, opts?: RequestOptions) { return this.post<DeliveryQuote>('delivery-quotes', params, opts); }
  retrieve(id: string, opts?: RequestOptions) { return this.get<DeliveryQuote>(`delivery-quotes/${enc(id)}`, undefined, opts); }
}

export class Deliveries extends Resource {
  /** Idempotency-Key is required by the API; the SDK sends one (pass your order id to make retries safe across processes). */
  create(params: CreateDeliveryParams, opts?: RequestOptions) { return this.post<Delivery>('deliveries', params, opts); }
  retrieve(id: string, opts?: RequestOptions) { return this.get<Delivery>(`deliveries/${enc(id)}`, undefined, opts); }
  list(params: ListParams & { status?: string; reference?: string; created_from?: string; created_to?: string } = {}, opts?: RequestOptions) { return this.page<Delivery>('deliveries', params, opts); }
  cancel(id: string, params: { reason?: string } = {}, opts?: RequestOptions) { return this.post<Delivery>(`deliveries/${enc(id)}/cancel`, params, opts); }
  redeliver(id: string, params: Params = {}, opts?: RequestOptions) { return this.post<Delivery>(`deliveries/${enc(id)}/redeliver`, params, opts); }
  returnToSender(id: string, params: Params = {}, opts?: RequestOptions) { return this.post<Delivery>(`deliveries/${enc(id)}/return`, params, opts); }
  tip(id: string, params: { amount: number }, opts?: RequestOptions) { return this.post<Delivery>(`deliveries/${enc(id)}/tip`, params, opts); }
  events(id: string, opts?: RequestOptions) { return this.page(`deliveries/${enc(id)}/events`, {}, opts); }
  location(id: string, opts?: RequestOptions) { return this.get(`deliveries/${enc(id)}/location`, undefined, opts); }
  proof(id: string, opts?: RequestOptions) { return this.get(`deliveries/${enc(id)}/proof`, undefined, opts); }
}

export class Errands extends Resource {
  types() { return this.page('errand-types'); }
  createQuote(params: Params, opts?: RequestOptions) { return this.post('errand-quotes', params, opts); }
  retrieveQuote(id: string) { return this.get(`errand-quotes/${enc(id)}`); }
  create(params: Params, opts?: RequestOptions) { return this.post('errands', params, opts); }
  retrieve(id: string) { return this.get(`errands/${enc(id)}`); }
  list(params: ListParams = {}) { return this.page('errands', params); }
  cancel(id: string, params: { reason?: string } = {}, opts?: RequestOptions) { return this.post(`errands/${enc(id)}/cancel`, params, opts); }
  approveOverspend(id: string, opts?: RequestOptions) { return this.post(`errands/${enc(id)}/overspend/approve`, {}, opts); }
  disputeOverspend(id: string, params: { reason: string }, opts?: RequestOptions) { return this.post(`errands/${enc(id)}/overspend/dispute`, params, opts); }
  events(id: string) { return this.page(`errands/${enc(id)}/events`); }
  location(id: string) { return this.get(`errands/${enc(id)}/location`); }
  receipt(id: string) { return this.get(`errands/${enc(id)}/receipt`); }
}

export class Rides extends Resource {
  vehicleTypes() { return this.page('vehicle-types'); }
  createQuote(params: Params, opts?: RequestOptions) { return this.post('ride-quotes', params, opts); }
  retrieveQuote(id: string) { return this.get(`ride-quotes/${enc(id)}`); }
  create(params: Params, opts?: RequestOptions) { return this.post('rides', params, opts); }
  retrieve(id: string) { return this.get(`rides/${enc(id)}`); }
  list(params: ListParams = {}) { return this.page('rides', params); }
  cancel(id: string, params: { reason?: string } = {}, opts?: RequestOptions) { return this.post(`rides/${enc(id)}/cancel`, params, opts); }
  events(id: string) { return this.page(`rides/${enc(id)}/events`); }
  location(id: string) { return this.get(`rides/${enc(id)}/location`); }
  tip(id: string, params: { amount: number }, opts?: RequestOptions) { return this.post(`rides/${enc(id)}/tip`, params, opts); }
  rate(id: string, params: { rating: number; comment?: string }, opts?: RequestOptions) { return this.post(`rides/${enc(id)}/rating`, params, opts); }
  receipt(id: string) { return this.get(`rides/${enc(id)}/receipt`); }
}

export class Bills extends Resource {
  services(params: ListParams = {}) { return this.page('bills/services', params); }
  plans(serviceId: string) { return this.page(`bills/services/${enc(serviceId)}/plans`); }
  validateCustomer(params: Params) { return this.post('bills/validate', params); }
  purchase(params: Params, opts?: RequestOptions) { return this.post('bills/purchases', params, opts); }
  retrievePurchase(id: string) { return this.get(`bills/purchases/${enc(id)}`); }
  purchases(params: ListParams = {}) { return this.page('bills/purchases', params); }
  requery(id: string, opts?: RequestOptions) { return this.post(`bills/purchases/${enc(id)}/requery`, {}, opts); }
}

export class Billing extends Resource {
  balance(opts?: RequestOptions) { return this.get('billing/balance', undefined, opts); }
  transactions(params: ListParams = {}, opts?: RequestOptions) { return this.page('billing/transactions', params, opts); }
  invoices(params: ListParams = {}, opts?: RequestOptions) { return this.page('billing/invoices', params, opts); }
  invoice(id: string, opts?: RequestOptions) { return this.get(`billing/invoices/${enc(id)}`, undefined, opts); }
}

export class Stores extends Resource {
  list(opts?: RequestOptions) { return this.page('stores', {}, opts); }
  retrieve(storeId: string, opts?: RequestOptions) { return this.get(`stores/${enc(storeId)}`, undefined, opts); }
  update(storeId: string, params: Params, opts?: RequestOptions) { return this.patch(`stores/${enc(storeId)}`, params, opts); }
  hours(storeId: string, opts?: RequestOptions) { return this.get(`stores/${enc(storeId)}/hours`, undefined, opts); }
  updateHours(storeId: string, params: Params, opts?: RequestOptions) { return this.put(`stores/${enc(storeId)}/hours`, params, opts); }
  open(storeId: string, opts?: RequestOptions) { return this.post(`stores/${enc(storeId)}/open`, {}, opts); }
  close(storeId: string, opts?: RequestOptions) { return this.post(`stores/${enc(storeId)}/close`, {}, opts); }
  pause(storeId: string, params: { until?: string; reason?: string } = {}, opts?: RequestOptions) { return this.post(`stores/${enc(storeId)}/pause`, params, opts); }
  resume(storeId: string, opts?: RequestOptions) { return this.post(`stores/${enc(storeId)}/resume`, {}, opts); }
  earnings(storeId: string, params: Query = {}, opts?: RequestOptions) { return this.get(`stores/${enc(storeId)}/earnings`, params, opts); }
  balance(storeId: string, opts?: RequestOptions) { return this.get(`stores/${enc(storeId)}/balance`, undefined, opts); }
  payouts(storeId: string, params: ListParams = {}, opts?: RequestOptions) { return this.page(`stores/${enc(storeId)}/payouts`, params, opts); }
}

export class Catalogue extends Resource {
  categories(storeId: string, opts?: RequestOptions) { return this.page(`stores/${enc(storeId)}/categories`, {}, opts); }
  createCategory(storeId: string, params: Params, opts?: RequestOptions) { return this.post(`stores/${enc(storeId)}/categories`, params, opts); }
  updateCategory(storeId: string, categoryId: string, params: Params, opts?: RequestOptions) { return this.patch(`stores/${enc(storeId)}/categories/${enc(categoryId)}`, params, opts); }
  deleteCategory(storeId: string, categoryId: string, opts?: RequestOptions) { return this.del(`stores/${enc(storeId)}/categories/${enc(categoryId)}`, opts); }
  products(storeId: string, params: ListParams = {}, opts?: RequestOptions) { return this.page(`stores/${enc(storeId)}/products`, params, opts); }
  product(storeId: string, productId: string, opts?: RequestOptions) { return this.get(`stores/${enc(storeId)}/products/${enc(productId)}`, undefined, opts); }
  createProduct(storeId: string, params: Params, opts?: RequestOptions) { return this.post(`stores/${enc(storeId)}/products`, params, opts); }
  updateProduct(storeId: string, productId: string, params: Params, opts?: RequestOptions) { return this.patch(`stores/${enc(storeId)}/products/${enc(productId)}`, params, opts); }
  deleteProduct(storeId: string, productId: string, opts?: RequestOptions) { return this.del(`stores/${enc(storeId)}/products/${enc(productId)}`, opts); }
  updateStock(storeId: string, productId: string, params: { in_stock?: boolean; quantity?: number; until?: string }, opts?: RequestOptions) { return this.patch(`stores/${enc(storeId)}/products/${enc(productId)}/stock`, params, opts); }
  bulkStock(storeId: string, params: Params, opts?: RequestOptions) { return this.patch(`stores/${enc(storeId)}/stock`, params, opts); }
  sync(storeId: string, params: Params, opts?: RequestOptions) { return this.post(`stores/${enc(storeId)}/catalogue/sync`, params, opts); }
  syncs(storeId: string, opts?: RequestOptions) { return this.page(`stores/${enc(storeId)}/catalogue/syncs`, {}, opts); }
  retrieveSync(storeId: string, syncId: string, opts?: RequestOptions) { return this.get(`stores/${enc(storeId)}/catalogue/syncs/${enc(syncId)}`, undefined, opts); }
}

export class StoreOrders extends Resource {
  private path(storeId: string, orderId: string) { return `stores/${enc(storeId)}/orders/${enc(orderId)}`; }
  list(storeId: string, params: ListParams = {}, opts?: RequestOptions) { return this.page(`stores/${enc(storeId)}/orders`, params, opts); }
  retrieve(storeId: string, orderId: string, opts?: RequestOptions) { return this.get(this.path(storeId, orderId), undefined, opts); }
  adjustments(storeId: string, orderId: string, opts?: RequestOptions) { return this.page(`${this.path(storeId, orderId)}/adjustments`, {}, opts); }
  accept(storeId: string, orderId: string, params: { prep_minutes?: number } = {}, opts?: RequestOptions) { return this.post(`${this.path(storeId, orderId)}/accept`, params, opts); }
  reject(storeId: string, orderId: string, params: { reason: string }, opts?: RequestOptions) { return this.post(`${this.path(storeId, orderId)}/reject`, params, opts); }
  ready(storeId: string, orderId: string, opts?: RequestOptions) { return this.post(`${this.path(storeId, orderId)}/ready`, {}, opts); }
  cancel(storeId: string, orderId: string, params: { reason: string }, opts?: RequestOptions) { return this.post(`${this.path(storeId, orderId)}/cancel`, params, opts); }
  /** Moves money (refund): Idempotency-Key required, sent automatically. */
  adjust(storeId: string, orderId: string, params: Params, opts?: RequestOptions) { return this.post(`${this.path(storeId, orderId)}/adjust`, params, opts); }
}

export class WebhookEndpoints extends Resource {
  list() { return this.page('webhook-endpoints'); }
  /** The signing secret (whsec_...) is returned only here and from rollSecret(). */
  create(params: { url: string; events?: string[] | null; description?: string }, opts?: RequestOptions) { return this.post('webhook-endpoints', params, opts); }
  retrieve(id: string) { return this.get(`webhook-endpoints/${enc(id)}`); }
  update(id: string, params: Params) { return this.patch(`webhook-endpoints/${enc(id)}`, params); }
  delete(id: string) { return this.del(`webhook-endpoints/${enc(id)}`); }
  test(id: string) { return this.post(`webhook-endpoints/${enc(id)}/test`); }
  rollSecret(id: string) { return this.post(`webhook-endpoints/${enc(id)}/roll-secret`); }
}

export class Events extends Resource {
  list(params: ListParams & { type?: string } = {}, opts?: RequestOptions) { return this.page('events', params, opts); }
  retrieve(id: string, opts?: RequestOptions) { return this.get(`events/${enc(id)}`, undefined, opts); }
}

/** Test keys only. */
export class Sandbox extends Resource {
  advanceDelivery(id: string, params: { status?: string; reason?: string; failure_code?: string } = {}, opts?: RequestOptions) { return this.post<Delivery>(`sandbox/deliveries/${enc(id)}/advance`, params, opts); }
  advanceErrand(id: string, params: Params = {}, opts?: RequestOptions) { return this.post(`sandbox/errands/${enc(id)}/advance`, params, opts); }
  advanceRide(id: string, params: Params = {}, opts?: RequestOptions) { return this.post(`sandbox/rides/${enc(id)}/advance`, params, opts); }
  advanceBillPurchase(id: string, params: Params = {}, opts?: RequestOptions) { return this.post(`sandbox/bills/purchases/${enc(id)}/advance`, params, opts); }
  createStoreOrder(storeId: string, params: Params = {}, opts?: RequestOptions) { return this.post(`sandbox/stores/${enc(storeId)}/orders`, params, opts); }
  advanceStoreOrder(storeId: string, orderId: string, params: Params = {}, opts?: RequestOptions) { return this.post(`sandbox/stores/${enc(storeId)}/orders/${enc(orderId)}/advance`, params, opts); }
  /** Platforms: move a test connected account to under_review, active, restricted or rejected. */
  advanceConnectedAccount(accountId: string, params: { to: 'under_review' | 'active' | 'restricted' | 'rejected'; requirement?: string | null }) { return this.post<ConnectedAccount>(`sandbox/connected-accounts/${enc(accountId)}/advance`, params, { kcaborAccount: null }); }
  /** Platforms: simulate the merchant disconnecting your test account. */
  deauthorizeConnectedAccountAsMerchant(accountId: string) { return this.post<ConnectedAccount>(`sandbox/connected-accounts/${enc(accountId)}/deauthorize-as-merchant`, {}, { kcaborAccount: null }); }
  /** Platforms: approve a test account's store. */
  approveConnectedAccountStore(accountId: string, storeId: string) { return this.post(`sandbox/connected-accounts/${enc(accountId)}/stores/${enc(storeId)}/approve`, {}, { kcaborAccount: null }); }
  /** Platforms: suspend a test account's store. */
  suspendConnectedAccountStore(accountId: string, storeId: string) { return this.post(`sandbox/connected-accounts/${enc(accountId)}/stores/${enc(storeId)}/suspend`, {}, { kcaborAccount: null }); }
}

/** Kcabor Connect (platforms): the merchants you onboard and run. These calls never carry the Kcabor-Account header. */
export class ConnectedAccounts extends Resource {
  list(params: ListParams & { status?: string; platform_reference?: string } = {}) { return this.page<ConnectedAccount>('connected-accounts', params, { kcaborAccount: null }); }
  /** Needs an Idempotency-Key: the SDK sends one. */
  create(params: CreateConnectedAccountParams, opts?: RequestOptions) { return this.post<ConnectedAccount>('connected-accounts', params, { ...opts, kcaborAccount: null }); }
  retrieve(id: string) { return this.get<ConnectedAccount>(`connected-accounts/${enc(id)}`, undefined, { kcaborAccount: null }); }
  update(id: string, params: UpdateConnectedAccountParams) { return this.patch<ConnectedAccount>(`connected-accounts/${enc(id)}`, params, { kcaborAccount: null }); }
  /** Takes effect at once. */
  deauthorize(id: string, params: { reason?: string } = {}, opts?: RequestOptions) { return this.post<ConnectedAccount>(`connected-accounts/${enc(id)}/deauthorize`, params, { ...opts, kcaborAccount: null }); }
  /** A one-time hosted onboarding link. The url is shown once and never replayed, so no Idempotency-Key is sent. */
  createOnboardingLink(id: string, params: { return_url: string; refresh_url: string; type?: 'account_onboarding' | 'account_update' }) {
    return this.post<OnboardingLink>(`connected-accounts/${enc(id)}/onboarding-links`, params, { idempotencyKey: null, kcaborAccount: null });
  }
}

/** "Connect with Kcabor" (OAuth with PKCE S256) for platforms. See also connectAuthorizeUrl(). */
export class Connect extends Resource {
  /** Redeem the single-use code (5 minutes). The response is the connected account: act for it with forAccount(). */
  exchangeCode(params: { code: string; code_verifier: string; redirect_uri: string }) {
    return this.post<ConnectedAccount>('connect/oauth/token', params, { idempotencyKey: null, kcaborAccount: null });
  }
}

/** Customer Ordering API (/v1/customer/*), called with an OAuth access token. */
export class Customer extends Resource {
  connection() { return this.get('customer/connection'); }
  profile() { return this.get('customer/profile'); }
  addresses() { return this.page('customer/addresses'); }
  stores(params: { address_id?: number | string; lat?: number; lng?: number; q?: string; type?: string; limit?: number } = {}) { return this.page('customer/stores', params); }
  menu(storeId: string, params: { q?: string; limit?: number } = {}) { return this.page(`customer/stores/${enc(storeId)}/menu`, params); }
  createQuote(params: Params) { return this.post('customer/quotes', params); }
  retrieveQuote(id: string) { return this.get(`customer/quotes/${enc(id)}`); }
  /** Idempotency-Key required, sent automatically. */
  placeOrder(params: Params, opts?: RequestOptions) { return this.post('customer/orders', params, opts); }
  orders(params: ListParams = {}) { return this.page('customer/orders', params); }
  retrieveOrder(id: string) { return this.get(`customer/orders/${enc(id)}`); }
  confirmationLink(id: string) { return this.post(`customer/orders/${enc(id)}/confirmation-link`); }
  cancelOrder(id: string, params: { reason?: string } = {}) { return this.post(`customer/orders/${enc(id)}/cancel`, params); }
  reorder(id: string) { return this.post(`customer/orders/${enc(id)}/reorder`); }
  advanceSandboxOrder(id: string, params: { status?: string } = {}) { return this.post(`customer/sandbox/orders/${enc(id)}/advance`, params); }
}
