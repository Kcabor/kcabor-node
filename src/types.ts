/** Money is an integer in kobo (NGN): 450000 = ₦4,500. Times are ISO 8601 strings. */
export type Kobo = number;

export interface Meta {
  request_id?: string;
  has_more?: boolean;
  next_cursor?: string | null;
  [key: string]: unknown;
}

/** Every resource carries at least these; unknown fields are kept. */
export interface KcaborObject {
  id: string;
  object?: string;
  [key: string]: unknown;
}

export type DeliveryMethod = 'walking' | 'bicycle' | 'motorcycle' | 'tricycle' | 'car';

export type DeliveryStatus =
  | 'scheduled' | 'pending' | 'rider_assigned' | 'at_pickup' | 'picked_up' | 'in_transit'
  | 'at_dropoff' | 'delivered' | 'cancelled' | 'failed' | 'returning' | 'returned';

export interface Contact {
  name?: string | null;
  phone?: string | null;
  email?: string | null;
}

export interface Stop {
  address: string;
  lat?: number;
  lng?: number;
  contact?: Contact;
  instructions?: string | null;
}

export interface DeliveryQuoteParams {
  pickup: Stop;
  dropoffs: Stop[];
  package?: { type_id?: number; description?: string; weight_kg?: number; value?: Kobo; insurance?: boolean };
  delivery_method?: DeliveryMethod | string;
  scheduled_for?: string;
  cash_on_delivery?: { amount: Kobo };
}

export interface DeliveryQuote extends KcaborObject {
  object: 'delivery_quote';
  environment: 'test' | 'live';
  currency: 'NGN';
  amount: Record<string, Kobo> & { total: Kobo };
  total: Kobo;
  distance_m: number;
  eta_minutes: number | null;
  delivery_method: string | null;
  available_tiers: { method: string | null; multiplier: number | null; max_km: number | null }[];
  cash_on_delivery: { amount: Kobo; fee: Kobo } | null;
  used: boolean;
  expires_at: string;
}

export interface CreateDeliveryParams {
  quote_id: string;
  reference?: string;
  max_price?: Kobo;
  notes?: string;
  pickup?: { contact?: Contact; instructions?: string };
  dropoffs?: { contact?: Contact; instructions?: string }[];
  proof?: { pin?: boolean; photo?: boolean };
  metadata?: Record<string, string>;
  sandbox?: { auto_advance?: boolean };
}

export interface Delivery extends KcaborObject {
  object: 'delivery';
  environment: 'test' | 'live';
  reference: string | null;
  status: DeliveryStatus;
  tracking_code: string | null;
  tracking_url: string | null;
  quote_id: string | null;
  price: Record<string, Kobo | string>;
  rider: Record<string, unknown> | null;
  metadata: Record<string, unknown>;
  created_at: string;
  updated_at: string;
}

export interface WebhookEvent<T = Record<string, unknown>> {
  id: string;
  object: 'event';
  type: string;
  api_version: string;
  created_at: string;
  environment: 'test' | 'live';
  /** Platforms: the connected account (acct_...) the event is about. Only on events sent to a connect endpoint. */
  account?: string;
  /** Merchants: the platform acting for you, on the copies of connection events sent to your own endpoints. */
  platform?: { id: string; name: string };
  data: { object: T; previous_status?: string; [key: string]: unknown };
}

export interface ListParams {
  limit?: number;
  starting_after?: string;
  [key: string]: string | number | boolean | null | undefined;
}

export type Params = Record<string, unknown>;

export type ConnectedAccountStatus = 'pending' | 'under_review' | 'active' | 'restricted' | 'rejected' | 'deauthorized';

/** Codes only, never personal data. See the requirements guide for what each code means. */
export interface AccountRequirements {
  currently_due: string[];
  eventually_due: string[];
  past_due: string[];
  pending_verification: string[];
  disabled_reason: string | null;
}

export interface ConnectedAccount extends KcaborObject {
  object: 'connected_account';
  environment: 'test' | 'live';
  status: ConnectedAccountStatus;
  business_type: 'individual' | 'company';
  platform_reference: string | null;
  business: { id: string; name: string } | null;
  stores: { id: number; name: string; status: 'active' | 'pending_approval' | 'suspended'; catalogue_authority: boolean }[];
  scopes: { requested: string[]; granted: string[] };
  fee_payer: 'platform' | 'account';
  application_fee: { percent_bps: number; flat_kobo: Kobo };
  capabilities: { store_management: string; marketplace_orders: string; deliveries: string; payouts: string };
  requirements: AccountRequirements;
  onboarding_type: string | null;
  metadata: Record<string, string>;
  created_at: string;
  connected_at: string | null;
  deauthorized_at: string | null;
}

export interface OnboardingLink extends KcaborObject {
  object: 'onboarding_link';
  url: string;
  type: 'account_onboarding' | 'account_update';
  expires_at: string;
}

export interface CreateConnectedAccountParams {
  /** Scopes you will ask the merchant to grant. */
  requested_scopes: string[];
  platform_reference?: string | null;
  business_type?: 'individual' | 'company' | null;
  email?: string | null;
  phone?: string | null;
  business?: { name?: string | null; legal_name?: string | null; rc_number?: string | null } | null;
  store?: { name?: string | null; vendor_type?: string | null; address?: string | null; latitude?: number | null; longitude?: number | null; phone?: string | null; email?: string | null } | null;
  fee_payer?: 'platform' | 'account' | null;
  application_fee?: { percent_bps?: number | null; flat_kobo?: Kobo | null } | null;
  metadata?: Record<string, string> | null;
}

export interface UpdateConnectedAccountParams {
  platform_reference?: string | null;
  business_type?: 'individual' | 'company';
  prefill?: Record<string, unknown> | null;
  requested_scopes?: string[];
  fee_payer?: 'platform' | 'account' | null;
  application_fee?: { percent_bps?: number | null; flat_kobo?: Kobo | null } | null;
  metadata?: Record<string, string> | null;
}
