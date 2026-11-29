# Design: real disbursement-destination configuration

## Types

```ts
// apps/api/src/applications/policy.ts
export type DisbursementDestination =
  | { type: 'borrower_account' }
  | { type: 'third_party'; ref: string; label: string }

export type DisbursementConfig =
  | { mode: 'full'; destination: DisbursementDestination }
  | {
      mode: 'split'
      splits: [
        { destination: DisbursementDestination; pct: number },
        { destination: DisbursementDestination; pct: number },
      ]
    }

export type Product = {
  // ...existing fields
  disbursement: DisbursementConfig
}
```

`PL` and `SL` are both configured
`{ mode: 'full', destination: { type: 'borrower_account' } }` — the exact
behavior they have today, now explicit instead of implicit in
`CoreBankingService`.

## Resolving destinations

A new pure function, `apps/api/src/core-banking/disbursement.ts`:

```ts
export type ResolvedDisbursement = {
  type: 'borrower_account' | 'third_party'
  ref: string
  label: string
  amount: number // centavos
}

export function resolveDisbursements(
  config: DisbursementConfig,
  principal: number,
  borrowerId: string,
): ResolvedDisbursement[]
```

- `borrower_account` resolves to `ref: \`SIM-${borrowerId}\``,
  `label: 'your Kalinaw account'` — identical to today's hardcoded value.
- `third_party` resolves to the configured `ref`/`label` verbatim.
- `split` computes each split's amount as
  `Math.round(principal * pct / 100)`, except the **last** split, which
  gets `principal - sum(every earlier split's amount)` — guaranteeing the
  two amounts always sum exactly to `principal` (AGENTS.md's money rule:
  integer centavos, no silent drift). `pct` values are validated to sum
  to 100 at the type level by convention; this function does not
  re-validate it at runtime since both are static, reviewed configuration,
  not external input.

This function is pure and unit-testable directly, without needing any
product that actually configures a split today — the same proof pattern
`real-adapter-conformance-mode` (IH-5) used for its own typed interface
ahead of a live `sandbox`/`live` consumer.

## CoreBankingService changes

`CreateLoanAccountInput` gains `productCode: ProductCode`.
`createAccount()` looks up `PRODUCTS[productCode].disbursement`, calls
`resolveDisbursements(config, principal, borrowerId)`, and stores the
resulting array on the new `disbursements` column instead of the old
single `disbTo` string. `getTransactions()` maps each stored destination
to its own `{ type: 'disbursement', amount, at, to: { type, ref, label } }`
transaction (same `disbursedAt` timestamp for all of them, since they are
one booking event).

`ApplicationsService.checkBooking()` passes `application.productCode`
through to `createAccount()` (it already has it on the loaded entity —
no new query).

## Migration Plan

New migration `AddLoanAccountDisbursements`:

1. Add `disbursements jsonb NULL` to `loan_account`.
2. Backfill every existing row:
   `disbursements = jsonb_build_array(jsonb_build_object('type', 'borrower_account', 'ref', disb_to, 'label', disb_to, 'amount', principal))`
   — every row created so far was a `borrower_account`-only, full-amount
   disbursement (today's only real behavior), so this is a faithful,
   lossless backfill, not a fabricated default.
3. `ALTER COLUMN disbursements SET NOT NULL`.
4. Drop the `disb_to` column.

`down()` reverses all four steps in order, reconstructing `disb_to` from
each row's first destination's `ref`.

## Contract / API changes

- `packages/contracts`: `loanAccountSchema` drops `disbTo: z.string()`,
  gains `disbursements: z.array(z.object({ type: z.enum(['borrower_account','third_party']), ref: z.string().min(1), label: z.string().min(1), amount: z.number().int() })).min(1)`.
- `loanTransactionSchema` gains
  `to: z.object({ type: z.enum(['borrower_account','third_party']), ref: z.string().min(1), label: z.string().min(1) })`.
- This is a breaking shape change to an internal API with exactly one
  real consumer (`apps/web`'s loan view) — updated in the same change, no
  back-compat shim needed (nothing else in this codebase reads `disbTo`
  from the real API; the simulated `/loan` page and backoffice mock
  screens read their own separate mock-store fields, untouched).

## Non-goals (restated from proposal.md)

No secured product, no collateral/LTV logic, no staff-facing destination
picker. See proposal.md. See `docs/adr/0010-disbursement-destination-
config-without-a-secured-product.md` for why this ships generically ahead
of any product that actually uses a non-default destination, and why the
core-banking requirement keeps its existing name.
