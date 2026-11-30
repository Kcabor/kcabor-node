# @kcabor/node

[![npm](https://img.shields.io/npm/v/@kcabor/node.svg)](https://www.npmjs.com/package/@kcabor/node) [![CI](https://github.com/Kcabor/kcabor-node/actions/workflows/ci.yml/badge.svg)](https://github.com/Kcabor/kcabor-node/actions/workflows/ci.yml) [![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

Source and issues: https://github.com/Kcabor/kcabor-node

The official Node.js and TypeScript library for the [Kcabor Developer API](https://partners.kcabor.com/developers/docs) (`https://api.kcabor.com/v1`). It covers deliveries, the merchant API, errands, rides, bills, billing, webhooks, events, the sandbox and the customer OAuth API.

- Has no runtime dependencies. It uses native `fetch` and Web Crypto, so it runs on Node 20+, Bun, Deno, Cloudflare Workers and Vercel Edge.
- Ships ESM and CommonJS builds with full TypeScript types.
- Test or live is picked from the key prefix: `kc_test_sk_…` or `kc_live_sk_…`.
- Retries 429, 5xx and network errors with backoff, and honours `Retry-After`.
- Sends an `Idempotency-Key` on every POST automatically and reuses it across retries.
- Has a typed error class for each error type. Each error carries `requestId`, `code` and `param`.
- Includes async pagination, a webhook signature check and an OAuth PKCE helper.

## Install

```bash
npm install @kcabor/node
```

## Quickstart

```ts
import Kcabor from '@kcabor/node';          // or: const { Kcabor } = require('@kcabor/node')

const kcabor = new Kcabor(process.env.KCABOR_SECRET_KEY!); // kc_test_sk_...

const quote = await kcabor.deliveryQuotes.create({
  pickup: { address: '12 Adeola Odeku, Victoria Island, Lagos', contact: { name: 'Shop', phone: '+2348012345678' } },
  dropoffs: [{ address: '1 Admiralty Way, Lekki Phase 1, Lagos', contact: { name: 'Ada', phone: '+2348098765432' } }],
  delivery_method: 'motorcycle',
});
console.log(quote.total, quote.expires_at); // kobo

const delivery = await kcabor.deliveries.create(
  { quote_id: quote.id, reference: 'ORDER-1001' },
  { idempotencyKey: 'order-1001' },          // optional
);
console.log(delivery.tracking_url, delivery.lastResponse?.requestId);

await kcabor.sandbox.advanceDelivery(delivery.id, { status: 'picked_up' }); // test keys only
```

## Resources

`account`, `deliveryQuotes`, `deliveries`, `errands`, `rides`, `bills`, `billing`, `stores`, `catalogue`, `storeOrders`, `webhookEndpoints`, `events`, `sandbox`, `connectedAccounts` and `connect` have the same methods as the [PHP SDK](../php/README.md#resources), with `list()` in place of `all()` and `delete()` in place of `remove()`. `kcabor.request(method, path, { query, body })` calls any endpoint the SDK does not cover yet.

## Platforms (Kcabor Connect)

If your business is an approved Kcabor platform, create connected accounts for your merchants and act for them with your own key. Nothing changes for a single business.

```ts
const account = await kcabor.connectedAccounts.create({ requested_scopes: ['stores:read', 'orders:read', 'orders:write'], platform_reference: 'shop-42' });
const link = await kcabor.connectedAccounts.createOnboardingLink(account.id, { return_url: 'https://app.example.com/connected', refresh_url: 'https://app.example.com/reconnect' });
// Send the merchant to link.url. When they return, retrieve the account: a redirect is not proof.

const merchant = kcabor.forAccount(account.id); // every call carries Kcabor-Account: acct_...
await merchant.stores.list();
await kcabor.storeOrders.list('12', {}, { kcaborAccount: account.id }); // or for one request only
```

- `forAccount()` returns a new client; `forAccount(null)` goes back to the platform. The `kcaborAccount` client option and the per-request `kcaborAccount` option (the last argument of the store, catalogue, order, delivery, quote, billing, event and sandbox methods) do the same. `connectedAccounts` and `connect` never send the header.
- Resources: `connectedAccounts.list/create/retrieve/update/deauthorize/createOnboardingLink`, `connect.exchangeCode`, and `sandbox.advanceConnectedAccount/deauthorizeConnectedAccountAsMerchant/approveConnectedAccountStore/suspendConnectedAccountStore`.
- "Connect with Kcabor": `connectAuthorizeUrl({ platform, redirectUri, scopes, state, codeChallenge })` with `generatePkce()`, then `kcabor.connect.exchangeCode({ code, code_verifier, redirect_uri })`.
- Errors: `account_not_active`, `account_restricted`, `scope_not_granted`, `platform_not_approved` and `connect_not_enabled` throw `ConnectAccountError` (a `PermissionError`). Other codes, such as `account_not_found`, `delivery_managed_by_platform` or `application_fee_not_allowed`, are in `error.code`.
- Types: `ConnectedAccount`, `OnboardingLink`, `AccountRequirements`; a webhook event has `account` (and `platform` on a merchant's copy).

## Pagination

```ts
const page = await kcabor.deliveries.list({ limit: 100, status: 'delivered' });
for await (const delivery of page.autoPagingIterator()) {
  // ...
}
```

## Errors

```ts
import { BillingError, InvalidRequestError, KcaborError } from '@kcabor/node';

try {
  await kcabor.deliveries.create({ quote_id });
} catch (err) {
  if (err instanceof BillingError) { /* top up */ }
  else if (err instanceof InvalidRequestError) console.log(err.code, err.param, err.requestId);
  else if (err instanceof KcaborError) throw err;
}
```

The error classes are `AuthenticationError`, `PermissionError`, `InvalidRequestError`, `IdempotencyError`, `BillingError`, `RateLimitError` (which has `retryAfter`), `ApiError`, `ApiConnectionError` and `SignatureVerificationError`.

## Webhooks

```ts
import express from 'express';
import { constructEvent } from '@kcabor/node';

app.post('/webhooks/kcabor', express.raw({ type: 'application/json' }), async (req, res) => {
  try {
    const event = await constructEvent(req.body, req.header('Kcabor-Signature'), process.env.KCABOR_WEBHOOK_SECRET!);
    if (event.type === 'delivery.delivered') { /* ... */ }
    res.sendStatus(200);
  } catch {
    res.sendStatus(400);
  }
});
```

Pass the **raw** body. The check uses HMAC-SHA256 over `"{t}.{body}"`, compares in constant time with a 300 s tolerance (set it with `{ tolerance }`), and accepts any matching `v1`. Deduplicate on `event.id`.

## Customer Ordering API (OAuth 2.0 + PKCE)

```ts
import { OAuth, KcaborCustomer, generatePkce, generateState } from '@kcabor/node';

const oauth = new OAuth('kc_test_cli_...', 'https://app.example.com/callback');
const { verifier, challenge } = await generatePkce();
const state = generateState();                                // keep verifier + state in the session
res.redirect(oauth.authorizationUrl({ scopes: ['catalogue:read', 'orders:write'], state, codeChallenge: challenge }));

// callback, after checking state:
const tokens = await oauth.exchangeCode(code, verifier);
const customer = new KcaborCustomer(tokens.access_token);
const stores = await customer.customer.stores({ address_id: 12 });
```

## Development

```bash
npm install
npm test        # vitest with a mocked fetch, no network calls
npm run build   # dist/esm + dist/cjs
```

MIT licensed.
