# Changelog

All notable changes to this package are documented here. The format follows Keep a Changelog; versions follow SemVer.

## Unreleased

## 1.1.0 - 2026-12-01

Kcabor Connect for platforms. Backwards compatible: nothing changes unless you use the new options.

- `client.forAccount('acct_...')`, the `kcaborAccount` client option and the per-request `kcaborAccount` option send `Kcabor-Account`.
- New `connectedAccounts` and `connect` resources, `sandbox.advanceConnectedAccount` and friends, `connectAuthorizeUrl()`.
- Types `ConnectedAccount`, `OnboardingLink`, `AccountRequirements`; `WebhookEvent.account` and `.platform`.
- `ConnectAccountError` (extends `PermissionError`) for the Connect 403 codes.

- `rides.tip()`, `rides.rate()`, `rides.receipt()` and `bills.requery()`.

## 1.0.0 - 2026-11-28

- First release, covering Kcabor API version 2026-12-01 (api.kcabor.com/v1).
