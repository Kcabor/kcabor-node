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
  data: { object: T; previous_status?: string; [key: string]: unknown };
}

export interface ListParams {
  limit?: number;
  starting_after?: string;
  [key: string]: string | number | boolean | null | undefined;
}

export type Params = Record<string, unknown>;
