import { Page } from './pagination.js';
import type { Query, RequestOptions, Transport } from './transport.js';
import type {
  CreateDeliveryParams, Delivery, DeliveryQuote, DeliveryQuoteParams, KcaborObject, ListParams, Meta, Params,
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

  protected get<T = Obj>(path: string, query?: Query): Promise<WithResponse<T>> {
    return this.call<T>('GET', path, undefined, undefined, query);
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

  protected del<T = Obj>(path: string): Promise<WithResponse<T>> {
    return this.call<T>('DELETE', path);
  }

  protected async page<T = Obj>(path: string, params: ListParams = {}): Promise<Page<T>> {
    const res = await this.transport.request<{ data?: T[]; meta?: Meta }>('GET', path, params);
    const data = Array.isArray(res.body?.data) ? res.body.data : [];
    return new Page<T>(data, res.body?.meta ?? {}, (next) => this.page<T>(path, next), params);
  }
}

export class Account extends Resource {
  ping() { return this.get('ping'); }
  me() { return this.get('me'); }
}

export class DeliveryQuotes extends Resource {
  create(params: DeliveryQuoteParams, opts?: RequestOptions) { return this.post<DeliveryQuote>('delivery-quotes', params, opts); }
  retrieve(id: string) { return this.get<DeliveryQuote>(`delivery-quotes/${enc(id)}`); }
}

export class Deliveries extends Resource {
  /** Idempotency-Key is required by the API; the SDK sends one (pass your order id to make retries safe across processes). */
  create(params: CreateDeliveryParams, opts?: RequestOptions) { return this.post<Delivery>('deliveries', params, opts); }
  retrieve(id: string) { return this.get<Delivery>(`deliveries/${enc(id)}`); }
  list(params: ListParams & { status?: string; reference?: string; created_from?: string; created_to?: string } = {}) { return this.page<Delivery>('deliveries', params); }
  cancel(id: string, params: { reason?: string } = {}, opts?: RequestOptions) { return this.post<Delivery>(`deliveries/${enc(id)}/cancel`, params, opts); }
  redeliver(id: string, params: Params = {}, opts?: RequestOptions) { return this.post<Delivery>(`deliveries/${enc(id)}/redeliver`, params, opts); }
  returnToSender(id: string, params: Params = {}, opts?: RequestOptions) { return this.post<Delivery>(`deliveries/${enc(id)}/return`, params, opts); }
  tip(id: string, params: { amount: number }, opts?: RequestOptions) { return this.post<Delivery>(`deliveries/${enc(id)}/tip`, params, opts); }
  events(id: string) { return this.page(`deliveries/${enc(id)}/events`); }
  location(id: string) { return this.get(`deliveries/${enc(id)}/location`); }
  proof(id: string) { return this.get(`deliveries/${enc(id)}/proof`); }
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
  balance() { return this.get('billing/balance'); }
  transactions(params: ListParams = {}) { return this.page('billing/transactions', params); }
  invoices(params: ListParams = {}) { return this.page('billing/invoices', params); }
  invoice(id: string) { return this.get(`billing/invoices/${enc(id)}`); }
}

export class Stores extends Resource {
  list() { return this.page('stores'); }
  retrieve(storeId: string) { return this.get(`stores/${enc(storeId)}`); }
  update(storeId: string, params: Params) { return this.patch(`stores/${enc(storeId)}`, params); }
  hours(storeId: string) { return this.get(`stores/${enc(storeId)}/hours`); }
  updateHours(storeId: string, params: Params) { return this.put(`stores/${enc(storeId)}/hours`, params); }
  open(storeId: string) { return this.post(`stores/${enc(storeId)}/open`); }
  close(storeId: string) { return this.post(`stores/${enc(storeId)}/close`); }
  pause(storeId: string, params: { until?: string; reason?: string } = {}) { return this.post(`stores/${enc(storeId)}/pause`, params); }
  resume(storeId: string) { return this.post(`stores/${enc(storeId)}/resume`); }
  earnings(storeId: string, params: Query = {}) { return this.get(`stores/${enc(storeId)}/earnings`, params); }
  balance(storeId: string) { return this.get(`stores/${enc(storeId)}/balance`); }
  payouts(storeId: string, params: ListParams = {}) { return this.page(`stores/${enc(storeId)}/payouts`, params); }
}

export class Catalogue extends Resource {
  categories(storeId: string) { return this.page(`stores/${enc(storeId)}/categories`); }
  createCategory(storeId: string, params: Params) { return this.post(`stores/${enc(storeId)}/categories`, params); }
  updateCategory(storeId: string, categoryId: string, params: Params) { return this.patch(`stores/${enc(storeId)}/categories/${enc(categoryId)}`, params); }
  deleteCategory(storeId: string, categoryId: string) { return this.del(`stores/${enc(storeId)}/categories/${enc(categoryId)}`); }
  products(storeId: string, params: ListParams = {}) { return this.page(`stores/${enc(storeId)}/products`, params); }
  product(storeId: string, productId: string) { return this.get(`stores/${enc(storeId)}/products/${enc(productId)}`); }
  createProduct(storeId: string, params: Params) { return this.post(`stores/${enc(storeId)}/products`, params); }
  updateProduct(storeId: string, productId: string, params: Params) { return this.patch(`stores/${enc(storeId)}/products/${enc(productId)}`, params); }
  deleteProduct(storeId: string, productId: string) { return this.del(`stores/${enc(storeId)}/products/${enc(productId)}`); }
  updateStock(storeId: string, productId: string, params: { in_stock?: boolean; quantity?: number; until?: string }) { return this.patch(`stores/${enc(storeId)}/products/${enc(productId)}/stock`, params); }
  bulkStock(storeId: string, params: Params) { return this.patch(`stores/${enc(storeId)}/stock`, params); }
  sync(storeId: string, params: Params, opts?: RequestOptions) { return this.post(`stores/${enc(storeId)}/catalogue/sync`, params, opts); }
  syncs(storeId: string) { return this.page(`stores/${enc(storeId)}/catalogue/syncs`); }
  retrieveSync(storeId: string, syncId: string) { return this.get(`stores/${enc(storeId)}/catalogue/syncs/${enc(syncId)}`); }
}

export class StoreOrders extends Resource {
  private path(storeId: string, orderId: string) { return `stores/${enc(storeId)}/orders/${enc(orderId)}`; }
  list(storeId: string, params: ListParams = {}) { return this.page(`stores/${enc(storeId)}/orders`, params); }
  retrieve(storeId: string, orderId: string) { return this.get(this.path(storeId, orderId)); }
  adjustments(storeId: string, orderId: string) { return this.page(`${this.path(storeId, orderId)}/adjustments`); }
  accept(storeId: string, orderId: string, params: { prep_minutes?: number } = {}) { return this.post(`${this.path(storeId, orderId)}/accept`, params); }
  reject(storeId: string, orderId: string, params: { reason: string }) { return this.post(`${this.path(storeId, orderId)}/reject`, params); }
  ready(storeId: string, orderId: string) { return this.post(`${this.path(storeId, orderId)}/ready`); }
  cancel(storeId: string, orderId: string, params: { reason: string }) { return this.post(`${this.path(storeId, orderId)}/cancel`, params); }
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
  list(params: ListParams & { type?: string } = {}) { return this.page('events', params); }
  retrieve(id: string) { return this.get(`events/${enc(id)}`); }
}

/** Test keys only. */
export class Sandbox extends Resource {
  advanceDelivery(id: string, params: { status?: string; reason?: string; failure_code?: string } = {}) { return this.post<Delivery>(`sandbox/deliveries/${enc(id)}/advance`, params); }
  advanceErrand(id: string, params: Params = {}) { return this.post(`sandbox/errands/${enc(id)}/advance`, params); }
  advanceRide(id: string, params: Params = {}) { return this.post(`sandbox/rides/${enc(id)}/advance`, params); }
  advanceBillPurchase(id: string, params: Params = {}) { return this.post(`sandbox/bills/purchases/${enc(id)}/advance`, params); }
  createStoreOrder(storeId: string, params: Params = {}) { return this.post(`sandbox/stores/${enc(storeId)}/orders`, params); }
  advanceStoreOrder(storeId: string, orderId: string, params: Params = {}) { return this.post(`sandbox/stores/${enc(storeId)}/orders/${enc(orderId)}/advance`, params); }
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
