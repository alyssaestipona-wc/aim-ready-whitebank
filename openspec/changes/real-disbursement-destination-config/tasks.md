# Tasks

- [x] 1. Add `DisbursementDestination`/`DisbursementConfig` types and a
      `disbursement` field to `Product` in
      `apps/api/src/applications/policy.ts`; configure `PL` and `SL` as
      `{ mode: 'full', destination: { type: 'borrower_account' } }`.
- [x] 2. Add `apps/api/src/core-banking/disbursement.ts` exporting
      `resolveDisbursements()` per design.md, with unit tests covering:
      full/borrower_account, full/third_party, and split (including the
      last-destination-absorbs-remainder rounding rule, with a principal
      that doesn't divide evenly by the configured percentages).
- [x] 3. Write migration `AddLoanAccountDisbursements` (add nullable
      `disbursements` jsonb → backfill from `disb_to` → NOT NULL → drop
      `disb_to`), with `up`/`down` both implemented.
- [x] 4. Update `LoanAccountEntity`: replace `disbTo` column with
      `disbursements` jsonb column.
- [x] 5. Update `CoreBankingService`: `CreateLoanAccountInput` gains
      `productCode`; `createAccount()` resolves destinations via
      `resolveDisbursements()` instead of hardcoding one; `LoanAccount`/
      `toLoanAccount()` expose `disbursements` instead of `disbTo`;
      `getTransactions()` emits one transaction per destination.
- [x] 6. Update `ApplicationsService.checkBooking()` to pass
      `application.productCode` through to `createAccount()`.
- [x] 7. Update `packages/contracts`'s `loanAccountSchema` and
      `loanTransactionSchema` per design.md.
- [x] 8. Update `apps/web/src/app/my-applications/page.tsx`'s loan view to
      render one "Released" line per destination.
- [x] 9. Update/add tests: `core-banking.service.integration.spec.ts`
      (account creation records `disbursements`, a split-configured test
      product disburses to two destinations, transactions reflect them),
      `applications.service.integration.spec.ts` if `checkBooking`
      assertions reference `disbTo`, `apps/web`'s
      `my-applications.test.tsx` fixture/assertions, and
      `packages/contracts` schema tests if any exist.
- [x] 10. Run `apps/api`, `packages/core`/`packages/contracts`, and
      `apps/web` test suites; confirm green (ignoring the known
      pre-existing flaky-pollution class).
