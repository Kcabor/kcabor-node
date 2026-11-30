import {
  Account, Billing, Bills, Catalogue, Connect, ConnectedAccounts, Customer, Deliveries, DeliveryQuotes, Errands, Events, Rides, Sandbox,
  StoreOrders, Stores, WebhookEndpoints,
} from './resources.js';
import { Transport, type ClientOptions, type Query, type RawResponse, type RequestOptions } from './transport.js';

export type Environment = 'test' | 'live';

/** "test" or "live" from a kc_test_... / kc_live_... key or token. */
export function environmentOf(keyOrToken: string): Environment {
  if (keyOrToken.startsWith('kc_live_')) return 'live';
  if (keyOrToken.startsWith('kc_test_')) return 'test';
  throw new Error('Not a Kcabor key or token (expected kc_test_... or kc_live_...).');
}

/**
 * Kcabor Developer API client for a business secret key.
 *
 *   const kcabor = new Kcabor(process.env.KCABOR_SECRET_KEY!);
 *   const quote = await kcabor.deliveryQuotes.create({ pickup: {...}, dropoffs: [{...}] });
 */
export class Kcabor {
  readonly account: Account;
  readonly deliveryQuotes: DeliveryQuotes;
  readonly deliveries: Deliveries;
  readonly errands: Errands;
  readonly rides: Rides;
  readonly bills: Bills;
  readonly billing: Billing;
  readonly stores: Stores;
  readonly catalogue: Catalogue;
  readonly storeOrders: StoreOrders;
  readonly webhookEndpoints: WebhookEndpoints;
  readonly events: Events;
  readonly sandbox: Sandbox;
  /** Platforms: create, read, update and disconnect the merchants you onboard. */
  readonly connectedAccounts: ConnectedAccounts;
  /** Platforms: "Connect with Kcabor" code exchange. */
  readonly connect: Connect;
  readonly environment: Environment;
  private readonly transport: Transport;

  constructor(private readonly apiKey: string, private readonly options: ClientOptions = {}) {
    if (!/^kc_(test|live)_sk_/.test(apiKey ?? '')) {
      throw new Error('A Kcabor secret key starts with kc_test_sk_ or kc_live_sk_. Use KcaborCustomer for OAuth access tokens.');
    }
    this.environment = environmentOf(apiKey);
    this.transport = new Transport(apiKey, options);
    this.account = new Account(this.transport);
    this.deliveryQuotes = new DeliveryQuotes(this.transport);
    this.deliveries = new Deliveries(this.transport);
    this.errands = new Errands(this.transport);
    this.rides = new Rides(this.transport);
    this.bills = new Bills(this.transport);
    this.billing = new Billing(this.transport);
    this.stores = new Stores(this.transport);
    this.catalogue = new Catalogue(this.transport);
    this.storeOrders = new StoreOrders(this.transport);
    this.webhookEndpoints = new WebhookEndpoints(this.transport);
    this.events = new Events(this.transport);
    this.sandbox = new Sandbox(this.transport);
    this.connectedAccounts = new ConnectedAccounts(this.transport);
    this.connect = new Connect(this.transport);
  }

  /**
   * A client that acts for one connected account: every request carries Kcabor-Account: acct_...
   * Same key and options; this client is not changed. Pass null to act for the platform itself.
   *
   *   await kcabor.forAccount('acct_01jf...').stores.list();
   */
  forAccount(account: string | null): Kcabor {
    return new Kcabor(this.apiKey, { ...this.options, kcaborAccount: account });
  }

  get isTest(): boolean {
    return this.environment === 'test';
  }

  /** Call any endpoint the SDK has no method for yet. Returns the raw envelope. */
  request<T = unknown>(method: string, path: string, options: { query?: Query; body?: unknown } & RequestOptions = {}): Promise<RawResponse<T>> {
    const { query, body, ...rest } = options;
    return this.transport.request<T>(method, path, query, body, rest);
  }
}

/** Customer Ordering API client for an OAuth access token (kc_test_oat_... / kc_live_oat_...). */
export class KcaborCustomer {
  readonly customer: Customer;
  readonly environment: Environment;

  constructor(accessToken: string, options: ClientOptions = {}) {
    if (!/^kc_(test|live)_oat_/.test(accessToken ?? '')) {
      throw new Error('A customer access token starts with kc_test_oat_ or kc_live_oat_.');
    }
    this.environment = environmentOf(accessToken);
    this.customer = new Customer(new Transport(accessToken, options));
  }
}

export default Kcabor;

export * from './errors.js';
export * from './types.js';
export * as webhooks from './webhooks.js';
export { constructEvent, verifySignature, isValidSignature, generateTestHeader, SIGNATURE_HEADER } from './webhooks.js';
export { connectAuthorizeUrl, CONNECT_AUTHORIZE_URL } from './oauth.js';
export type { ConnectAuthorizeParams } from './oauth.js';
export { OAuth, generatePkce, pkceChallenge, generateState, AUTHORIZE_URL, TOKEN_BASE_URL } from './oauth.js';
export type { CustomerScope, TokenResponse, OAuthOptions } from './oauth.js';
export { Page } from './pagination.js';
export { VERSION, DEFAULT_BASE_URL, uuid } from './transport.js';
export type { ClientOptions, RequestOptions, RawResponse, FetchLike, Query } from './transport.js';
export type { WithResponse, ResponseInfo } from './resources.js';
