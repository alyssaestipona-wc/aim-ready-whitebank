# Proposal: real disbursement-destination configuration (BKG-5)

## Why

BKG-5 ("Disburse to the right destination") is the one remaining core-MVP
sub-item still open. The booking/disbursement flow (`real-booking-and-
disbursement`, already archived) always pays the borrower's own simulated
account — `CoreBankingService.createAccount()` hardcodes
`disbTo: \`SIM-${borrowerId}\``, and `core-banking`'s own main spec says so
explicitly ("the recorded destination... SHALL be the borrower's own
account"). BKG-5's acceptance criteria require the destination (and an
optional split across two destinations) to be *driven by product
configuration*, not hardcoded, so a product like a home loan could default
to a developer escrow account instead.

No home-loan or other secured product exists anywhere in this codebase yet
(real or simulated) — that depends on Epic 6 (Collateral), which is
entirely unbuilt and out of scope here (confirmed via a full non-test grep
of the product catalog — only `PL`/`SL` exist in
`apps/api/src/applications/policy.ts`, both unsecured, both already paying
the borrower's own account today). This proposal does **not** invent a
home-loan product or build any collateral/LTV logic. It builds the
destination-configuration and split-amount *primitive* BKG-5 actually
asks for — generically, per product, so a future secured-product change
only has to set that product's own config, not touch this logic — and
proves the primitive works with real tests that configure a non-default
destination directly, the same way `real-adapter-conformance-mode` (IH-5)
proved its own typed interface without a live `sandbox`/`live` adapter yet
existing.

## What Changes

- `Product` (apps/api/src/applications/policy.ts) gains a `disbursement`
  config field: either `{ mode: 'full', destination }` or
  `{ mode: 'split', splits: [{ destination, pct }, ...] }`, where
  `destination` is `{ type: 'borrower_account' }` or
  `{ type: 'third_party'; ref: string; label: string }`. Both existing
  products (`PL`, `SL`) are configured `{ mode: 'full', destination: {
  type: 'borrower_account' } }` — identical behavior to today, explicit
  instead of hardcoded.
- A new, pure, exported function resolves a product's config plus a
  principal and borrower id into one or more concrete disbursement
  records (type, ref, label, amount in centavos) — the split case uses a
  last-destination-absorbs-remainder rule so the amounts always sum
  exactly to the principal (no silent centavo drift).
- `CoreBankingService.createAccount()` takes the application's
  `productCode`, resolves its destinations through that function instead
  of hardcoding one, and stores the resulting list.
- `LoanAccountEntity.disbTo: string` is replaced by
  `LoanAccountEntity.disbursements: jsonb` (array of the resolved
  records). A migration backfills every existing row's current `disb_to`
  value into the equivalent single-destination array before dropping the
  old column.
- `GET /applications/:id/loan`'s response (`packages/contracts`) exposes
  `account.disbursements` instead of `account.disbTo`; `getTransactions()`
  emits one transaction per destination, each carrying its own `to` and
  `amount`, instead of one transaction for the whole principal.
- The borrower's real loan view (`apps/web/src/app/my-applications/page.tsx`)
  renders one "Released" line per destination instead of assuming exactly
  one.

## Non-Goals

- No home-loan or any other secured product is introduced. No
  collateral, appraisal, or loan-to-value logic (Epic 6) is built.
- No UI to let staff *choose* a destination at booking time — destination
  is entirely product-configured, per BKG-5's own acceptance criteria
  ("product configuration determines the default destination").
- The simulated `/loan` page (`apps/web/src/app/loan/page.tsx`, the
  pre-existing fully-mock screen kept alongside the real one) is not
  touched.
- Splitting across more than two destinations is not built — BKG-5's AC
  only requires "or split... per product configuration" alongside the
  single-destination default; two-way split is the smallest slice that
  proves the mechanism.

## Impact

- Capability: `core-banking` (MODIFIED — destination is now product-
  configured, not a hardcoded borrower-account placeholder).
- Capability: `application-intake` (no requirement text change; the
  borrower's loan-view requirement already describes "transaction
  history" generically, and continues to hold with the new multi-entry
  shape).
- `apps/api`: `core-banking` module, a new migration, `applications.
  service.ts` (pass `productCode` through to `createAccount`).
- `packages/contracts`: `loanAccountSchema`/`loanTransactionSchema`.
- `apps/web`: `my-applications/page.tsx`'s loan view rendering.
