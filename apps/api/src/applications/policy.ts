import { toCentavos, type DecisionPolicy, type Grade } from '@aim-ready/core';

import type { ApplicationStage } from './application.entity';

export type ProductCode = 'PL' | 'SL';

/**
 * Where a product's disbursement goes - see `real-disbursement-
 * destination-config`'s design.md. `borrower_account` is resolved to a
 * simulated, deterministic value derived from the borrower's id (no real
 * captured bank-account data exists anywhere); `third_party` carries its
 * own configured reference and label.
 */
export type DisbursementDestination =
  | { type: 'borrower_account' }
  | { type: 'third_party'; ref: string; label: string };

/**
 * `split` divides one disbursement between exactly two destinations by
 * percentage - see `resolveDisbursements()` for the rounding rule that
 * keeps the two amounts summing exactly to the principal.
 */
export type DisbursementConfig =
  | { mode: 'full'; destination: DisbursementDestination }
  | {
      mode: 'split';
      splits: [
        { destination: DisbursementDestination; pct: number },
        { destination: DisbursementDestination; pct: number },
      ];
    };

export type Product = {
  code: ProductCode;
  name: string;
  min: number;
  max: number;
  tenorMin: number;
  tenorMax: number;
  feeRate: number;
  disbursement: DisbursementConfig;
};

/**
 * Tenant configuration (Kalinaw Bank), lifted verbatim from
 * `apps/web/src/mock/config.ts`'s `PRODUCTS`/`POLICY` - the same values,
 * not invented. Moving them into tenant-editable configuration is Epic
 * 12/13's own future change (see design.md's non-goals); for now this is
 * the one seeded source of truth the real decision pipeline reads, and
 * `apps/web`'s own copy stays for its client-side estimate only.
 */
export const PRODUCTS: Record<ProductCode, Product> = {
  PL: {
    code: 'PL',
    name: 'Personal loan',
    min: toCentavos(20000),
    max: toCentavos(500000),
    tenorMin: 6,
    tenorMax: 36,
    feeRate: 0.02,
    disbursement: { mode: 'full', destination: { type: 'borrower_account' } },
  },
  SL: {
    code: 'SL',
    name: 'Salary loan',
    min: toCentavos(10000),
    max: toCentavos(300000),
    tenorMin: 6,
    tenorMax: 24,
    feeRate: 0.015,
    disbursement: { mode: 'full', destination: { type: 'borrower_account' } },
  },
};

/**
 * `killSwitch`/`bureauDown` are not part of this static object - they are
 * now live, toggleable tenant configuration (`TenantConfigService`), not
 * hardcoded constants. `ApplicationsService.create()` composes the full
 * `DecisionPolicy` at call time: `{ ...POLICY, killSwitch, bureauDown }`.
 */
export const POLICY: Omit<DecisionPolicy, 'killSwitch' | 'bureauDown'> = {
  rules: [
    {
      id: 'age',
      name: 'Applicant age 21–65',
      type: 'Knockout',
      active: true,
      locked: true,
    },
    {
      id: 'sanctions',
      name: 'No sanctions or watchlist match',
      type: 'Knockout',
      active: true,
      locked: true,
    },
    {
      id: 'default',
      name: 'No existing default',
      type: 'Knockout',
      active: true,
    },
    {
      id: 'dti',
      name: 'Debt-to-income cap',
      type: 'Referral trigger',
      active: true,
      param: 40,
    },
    {
      id: 'mismatch',
      name: 'Declared vs verified income within 15%',
      type: 'Referral trigger',
      active: true,
    },
    {
      id: 'thin',
      name: 'Bureau file sufficient',
      type: 'Referral trigger',
      active: true,
    },
    {
      id: 'limit',
      name: 'Amount within auto-approval limit',
      type: 'Referral trigger',
      active: true,
    },
  ],
  bands: { approve: 700, decline: 600 },
  triggers: {
    grey: true,
    limit: true,
    thin: true,
    mismatch: true,
    dti: true,
    related: true,
  },
  autoLimits: { PL: toCentavos(200000), SL: toCentavos(150000) },
  automation: { PL: 'live', SL: 'live' },
  ruleSetVersion: 'v4',
  modelVersion: 'PL-Score 3.2',
  bankName: 'Kalinaw',
};

/** Lifted verbatim from `apps/backoffice/src/mock/constants.ts`'s `DECLINE_CODES`. */
export const DECLINE_REASON_CODES = [
  'Insufficient verified income',
  'Debt-to-income above policy',
  'Unable to verify information',
  'Recent missed payments on other loans',
] as const;

/** Lifted verbatim from `apps/backoffice/src/mock/constants.ts`'s `GRADE_RATE`. */
export const GRADE_RATE: Record<Grade, number> = {
  A: 1.1,
  B: 1.3,
  C: 1.5,
  D: 1.7,
  E: 1.9,
};

/**
 * Seeded per-stage SLA duration, in hours. `'Info requested'` is lifted
 * verbatim from the simulated console's own `requestInfo()` handler
 * (`apps/backoffice/src/mock/actions/cases.ts`'s `a.sla = 72`) - the one
 * real value that exists anywhere in this codebase. `Review` has no real
 * precedent to lift (the mock's own seeded SLA values are random per row,
 * not a formula) - 48 hours is a seeded placeholder default, not a lifted
 * real value, same as every other seeded constant in this file; the
 * Configuration epic's own future change replaces it with real tenant data.
 * A stage with no entry here (Offer/Declined/Disbursed/Withdrawn) reports
 * no SLA.
 */
export const SLA_HOURS: Partial<Record<ApplicationStage, number>> = {
  Review: 48,
  'Info requested': 72,
  /** Lifted verbatim from the simulated console's `recommend()`: `a.sla = 8`. */
  Approval: 8,
};

/**
 * Lifted verbatim from `apps/backoffice/src/mock/constants.ts`'s
 * `OVERRIDE_THRESHOLD`: the gap from the AI's own recommended amount (or a
 * decision flip) that requires a reason code and is classified "above"
 * rather than "below" threshold.
 */
export const OVERRIDE_THRESHOLD = toCentavos(50000);

/** Lifted verbatim from `apps/web`'s own simulated `UPLOAD_LIMIT_MB`. */
export const DOCUMENT_SIZE_LIMIT_MB = 10;

/** Matches the accepted-types note on the simulated upload screen: "PDF, JPG or PNG". */
export const ACCEPTED_DOCUMENT_TYPES = [
  'application/pdf',
  'image/jpeg',
  'image/png',
] as const;

/**
 * Seeded per-product/applicant-type checklist - not yet tenant
 * configuration (see design.md of `document-checklist`), same honesty this
 * codebase already applies to `GRADE_RATE`. Mirrors
 * the simulated console's own `docs` seeding exactly
 * (`apps/backoffice/src/mock/seed.ts`: `b.stable ? "Payslip" : "Business permit"`).
 */
export function requiredDocumentItems(
  stable: boolean,
): { itemId: string; label: string }[] {
  return [
    { itemId: 'gov-id', label: 'Government ID' },
    {
      itemId: 'income-proof',
      label: stable ? 'Payslip' : 'Business permit',
    },
  ];
}

/**
 * Closing-document checklist items (DOC-4), generated automatically by
 * `acceptOffer()` once a borrower accepts their offer. Fixed, not
 * per-product - no real secured-product (mortgage/title) closing-document
 * pipeline exists yet (Epic 6 is stretch-tier), so this is the one
 * unsecured-product closing set, matching the simulated console's own
 * `sign/page.tsx` (`DOCS`): loan agreement, promissory note, and the
 * disclosure statement (already acknowledged at acceptance time, not
 * signed again here).
 */
export function requiredClosingDocumentItems(): {
  itemId: string;
  label: string;
}[] {
  return [
    { itemId: 'disclosure-statement', label: 'Disclosure statement' },
    { itemId: 'loan-agreement', label: 'Loan agreement' },
    { itemId: 'promissory-note', label: 'Promissory note' },
  ];
}

/**
 * Re-exported from `@aim-ready/contracts` - the single shared source of
 * truth for these seeded lists, so apps/api's validation whitelist and
 * apps/backoffice's real UI can never silently drift apart (each used to
 * keep its own independent copy).
 */
export {
  BANK_STATEMENT_ITEM_ID,
  INFO_REQUEST_ITEMS,
  INFO_REQUEST_ITEM_IDS,
  OVERRIDE_REASON_CODES,
} from '@aim-ready/contracts';
