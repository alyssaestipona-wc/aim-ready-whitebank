import { z } from "zod"

/*
 * Kept as a single file with no internal relative imports: apps/api loads
 * this package at runtime (not just type-checks it), and a multi-file split
 * here broke under more than one of this monorepo's runtimes (Jest's
 * CommonJS resolver, Next.js's bundler, and plain Node's own module loader
 * each resolve a relative specifier differently) - one file sidesteps all
 * three at once.
 */

/**
 * Which frontend app a session belongs to. A session token issued for one
 * scope is rejected by every other app's own session verification, even
 * though all three apps share one identity service (apps/api).
 */
export const appScopeSchema = z.enum(["borrower", "staff", "admin"])
export type AppScope = z.infer<typeof appScopeSchema>

/** The nine PRD roles that can hold a staff-scoped session. */
export const staffRoleSchema = z.enum(["branch", "officer", "approver", "ops", "opssup", "risk", "compliance"])
export type StaffRole = z.infer<typeof staffRoleSchema>

export const roleSchema = z.union([z.literal("borrower"), staffRoleSchema, z.literal("admin")])
export type Role = z.infer<typeof roleSchema>

/** Decoded shape of a session token issued by apps/api's identity service. */
export const sessionTokenPayloadSchema = z.object({
  sub: z.string().min(1),
  tenantId: z.string().min(1),
  appScope: appScopeSchema,
  role: roleSchema,
  email: z.string().email(),
  iat: z.number(),
  exp: z.number(),
})
export type SessionTokenPayload = z.infer<typeof sessionTokenPayloadSchema>

export const loginRequestSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
  appScope: appScopeSchema,
})
export type LoginRequest = z.infer<typeof loginRequestSchema>

/** Every scope (borrower, staff, admin) logs in with one step and gets a session immediately. */
export const loginSessionResultSchema = z.object({
  ok: z.literal(true),
  kind: z.literal("session"),
  token: z.string().min(1),
  role: roleSchema,
  email: z.string().email(),
})
export type LoginSessionResult = z.infer<typeof loginSessionResultSchema>

export const loginErrorResultSchema = z.object({
  ok: z.literal(false),
  error: z.string().min(1),
})
export type LoginErrorResult = z.infer<typeof loginErrorResultSchema>

export const loginResponseSchema = z.discriminatedUnion("ok", [loginSessionResultSchema, loginErrorResultSchema])
export type LoginResponse = LoginSessionResult | LoginErrorResult

/** Self-service borrower registration; age is the only self-reported decisioning input (see `simulateNewBorrowerProfile` in `@aim-ready/core` for the rest). */
export const registerRequestSchema = z.object({
  email: z.string().email(),
  password: z.string().min(8).max(100),
  name: z.string().min(1).max(100),
  age: z.number().int().min(18).max(100),
})
export type RegisterRequest = z.infer<typeof registerRequestSchema>

/** A new borrower gets a session immediately, same as a one-step borrower login. */
export const registerResponseSchema = z.discriminatedUnion("ok", [loginSessionResultSchema, loginErrorResultSchema])
export type RegisterResponse = LoginSessionResult | LoginErrorResult

export const createApplicationRequestSchema = z.object({
  product: z.enum(["PL", "SL"]),
  amount: z.number().int().positive(),
  tenor: z.number().int().positive(),
  income: z.number().int().positive(),
  obligations: z.number().int().min(0),
  purpose: z.string().min(1),
  consentCredit: z.boolean(),
  consentData: z.boolean(),
  consentTerms: z.boolean(),
})
export type CreateApplicationRequest = z.infer<typeof createApplicationRequestSchema>

/**
 * `decision` is the full `DecisionRecord` from `@aim-ready/core`, left
 * untyped here rather than duplicated: ADR-0002 keeps `packages/contracts`
 * and `packages/core` from depending on each other, and both apps/api and
 * apps/web already import `DecisionRecord` from `@aim-ready/core` directly
 * for their own use, so the consumer casts to that shared type rather
 * than this package re-describing it.
 */
export const createApplicationSuccessSchema = z.object({
  ok: z.literal(true),
  applicationId: z.string().min(1),
  decision: z.unknown(),
})
export type CreateApplicationSuccess = z.infer<typeof createApplicationSuccessSchema>

export const createApplicationErrorSchema = z.object({
  ok: z.literal(false),
  error: z.string().min(1),
})
export type CreateApplicationError = z.infer<typeof createApplicationErrorSchema>

export const createApplicationResponseSchema = z.union([createApplicationSuccessSchema, createApplicationErrorSchema])
export type CreateApplicationResponse = CreateApplicationSuccess | CreateApplicationError

/** INT-1's real pre-application calculator - stateless, unauthenticated, creates no application. */
export const estimateRequestSchema = z.object({
  product: z.enum(["PL", "SL"]),
  amount: z.number().int().positive(),
  tenor: z.number().int().positive(),
})
export type EstimateRequest = z.infer<typeof estimateRequestSchema>

export const estimateSuccessSchema = z.object({
  ok: z.literal(true),
  monthlyPayment: z.number().int().positive(),
})
export type EstimateSuccess = z.infer<typeof estimateSuccessSchema>

export const estimateErrorSchema = z.object({
  ok: z.literal(false),
  error: z.string().min(1),
})
export type EstimateError = z.infer<typeof estimateErrorSchema>

export const estimateResponseSchema = z.union([estimateSuccessSchema, estimateErrorSchema])
export type EstimateResponse = EstimateSuccess | EstimateError

/**
 * A saved draft's fields, as the API returns them: every field present but
 * `null` when unset (the service never omits a key) - distinct from the
 * save request below, where an unset field is omitted, not sent as `null`.
 * See `real-application-draft-resume`.
 */
export const applicationDraftFieldsSchema = z.object({
  amount: z.number().int().positive().nullable(),
  tenor: z.number().int().positive().nullable(),
  income: z.number().int().positive().nullable(),
  obligations: z.number().int().min(0).nullable(),
  purpose: z.string().min(1).nullable(),
  consentCredit: z.boolean().nullable(),
  consentData: z.boolean().nullable(),
  consentTerms: z.boolean().nullable(),
})
export type ApplicationDraftFields = z.infer<typeof applicationDraftFieldsSchema>

/** Mirrors `createApplicationRequestSchema`, every field optional (omitted, not `null`) - `product` is a path param, not a body field. */
export const saveApplicationDraftRequestSchema = z.object({
  amount: z.number().int().positive().optional(),
  tenor: z.number().int().positive().optional(),
  income: z.number().int().positive().optional(),
  obligations: z.number().int().min(0).optional(),
  purpose: z.string().min(1).optional(),
  consentCredit: z.boolean().optional(),
  consentData: z.boolean().optional(),
  consentTerms: z.boolean().optional(),
})
export type SaveApplicationDraftRequest = z.infer<typeof saveApplicationDraftRequestSchema>

export const applicationDraftResponseSchema = z.object({
  ok: z.literal(true),
  draft: applicationDraftFieldsSchema.nullable(),
})
export type ApplicationDraftResponse = z.infer<typeof applicationDraftResponseSchema>

/** INT-2: a branch officer captures a walk-in application for a new-to-bank customer. Response shape is the same `createApplicationResponseSchema`. */
export const createBranchApplicationRequestSchema = createApplicationRequestSchema.extend({
  customerEmail: z.string().email(),
  customerName: z.string().min(1).max(100),
  customerAge: z.number().int().min(18).max(100),
})
export type CreateBranchApplicationRequest = z.infer<typeof createBranchApplicationRequestSchema>

/** A tenant-scoped staff list row. `outcome`/`grade` are read off the stored decision record. */
export const staffApplicationListItemSchema = z.object({
  id: z.string().min(1),
  applicantName: z.string().min(1),
  productCode: z.string().min(1),
  amount: z.number().int(),
  tenor: z.number().int(),
  stage: z.string().min(1),
  outcome: z.string().min(1),
  grade: z.string().min(1).nullable(),
  assigneeId: z.string().min(1).nullable(),
  /** The decision pipeline's own referral/knockout trigger text; "" when none applied (straight-through auto-approve). */
  referralReason: z.string(),
  slaHoursLeft: z.number().nullable(),
})
export type StaffApplicationListItem = z.infer<typeof staffApplicationListItemSchema>

export const staffApplicationListResponseSchema = z.array(staffApplicationListItemSchema)
export type StaffApplicationListResponse = z.infer<typeof staffApplicationListResponseSchema>

/** Real counts behind WF-1's queue-screen KPI tiles (My queue / Team queue / Unassigned / Past SLA / Bank-wide open). */
export const queueCountsSchema = z.object({
  mine: z.number().int().nonnegative(),
  team: z.number().int().nonnegative(),
  unassigned: z.number().int().nonnegative(),
  pastSla: z.number().int().nonnegative(),
  bankWideOpen: z.number().int().nonnegative(),
})
export type QueueCounts = z.infer<typeof queueCountsSchema>

/**
 * A borrower's own list row. Deliberately narrower than
 * `staffApplicationListItemSchema` - no score, grade, rules, reviewerId,
 * ruleSetVersion, or modelVersion. Structurally distinct (not a subset/pick
 * of the staff schema) so a future change can't accidentally leak staff-only
 * fields to a borrower through this path.
 */
export const borrowerApplicationListItemSchema = z.object({
  id: z.string().min(1),
  productCode: z.string().min(1),
  amount: z.number().int(),
  tenor: z.number().int(),
  stage: z.string().min(1),
  outcome: z.string().min(1),
  declineReasonCode: z.string().min(1).nullable(),
  createdAt: z.coerce.date(),
})
export type BorrowerApplicationListItem = z.infer<typeof borrowerApplicationListItemSchema>

export const borrowerApplicationListResponseSchema = z.array(borrowerApplicationListItemSchema)
export type BorrowerApplicationListResponse = z.infer<typeof borrowerApplicationListResponseSchema>

/** The Truth-in-Lending disclosure for a borrower's own `Offer`-stage application, matching `@aim-ready/core`'s `Disclosure` shape exactly. */
export const borrowerDisclosureResponseSchema = z.object({
  principal: z.number().int(),
  months: z.number().int(),
  monthlyPayment: z.number().int(),
  lastPayment: z.number().int(),
  fee: z.number().int(),
  netProceeds: z.number().int(),
  totalOfPayments: z.number().int(),
  financeCharge: z.number().int(),
  effectiveRatePct: z.number(),
})
export type BorrowerDisclosureResponse = z.infer<typeof borrowerDisclosureResponseSchema>

/** One resolved disbursement destination - see `real-disbursement-destination-config`'s design.md. */
export const disbursementDestinationSchema = z.object({
  type: z.enum(["borrower_account", "third_party"]),
  ref: z.string().min(1),
  label: z.string().min(1),
  amount: z.number().int(),
})

/** A booked loan account, matching `apps/api`'s `core-banking` module's `LoanAccount` shape. */
export const loanAccountSchema = z.object({
  id: z.string().min(1),
  applicationId: z.string().min(1),
  loanNo: z.string().min(1),
  principal: z.number().int(),
  tenor: z.number().int(),
  grade: z.enum(["A", "B", "C", "D", "E"]),
  monthlyPayment: z.number().int(),
  disbursements: z.array(disbursementDestinationSchema).min(1),
  status: z.literal("Active"),
  disbursedAt: z.string().min(1),
})

export const loanScheduleRowSchema = z.object({
  period: z.number().int(),
  payment: z.number().int(),
  balance: z.number().int(),
})

export const loanTransactionSchema = z.object({
  type: z.literal("disbursement"),
  amount: z.number().int(),
  at: z.string().min(1),
  to: z.object({
    type: z.enum(["borrower_account", "third_party"]),
    ref: z.string().min(1),
    label: z.string().min(1),
  }),
})

/**
 * SS-3's real loan view. `account`/`schedule`/`transactions` are
 * core-banking data; `netProceeds`/`effectiveRatePct` are disclosure math
 * (computed from the account's own frozen terms), not core-banking data -
 * see `real-loan-view`'s design.md.
 */
export const loanViewResponseSchema = z.object({
  account: loanAccountSchema,
  schedule: z.array(loanScheduleRowSchema),
  transactions: z.array(loanTransactionSchema),
  netProceeds: z.number().int(),
  effectiveRatePct: z.number(),
})
export type LoanViewResponse = z.infer<typeof loanViewResponseSchema>

/** The owning officer's recommendation on a `Review`-stage application, once made. */
export const recommendationSchema = z.object({
  by: z.string().min(1),
  decision: z.enum(["approve", "counter", "decline"]),
  amount: z.number().int(),
  tenor: z.number().int(),
  reasonCode: z.string().min(1).nullable(),
  overrideLevel: z.enum(["above", "below"]).nullable(),
  note: z.string().min(1).nullable(),
  recommendedAt: z.string().min(1),
})
export type RecommendationShape = z.infer<typeof recommendationSchema>

/** The AI's own implicit recommendation for a referred application - derived, never stored separately. */
export const aiRecommendationSchema = z.object({
  decision: z.literal("approve"),
  amount: z.number().int(),
  tenor: z.number().int(),
})
export type AiRecommendationShape = z.infer<typeof aiRecommendationSchema>

/**
 * A synthesized point on an application's timeline - never a true
 * immutable event log. An action whose fields were since overwritten or
 * cleared by a later action (e.g. a pick once recommended, a resolved
 * information request, a superseded recommendation) will not appear.
 */
export const activityEventSchema = z.object({
  at: z.string().min(1),
  what: z.string().min(1),
  who: z.string().min(1).nullable(),
})
export type ActivityEvent = z.infer<typeof activityEventSchema>

/**
 * `decision` is `z.unknown()` for the same ADR-0002 reason as
 * `createApplicationSuccessSchema`. `'Sent for signature'`/`'Signed'`/
 * `'Acknowledged'` are the closing-document states (DOC-4) `acceptOffer()`/
 * `signClosingDocuments()` write - see design.md of `document-signing`.
 */
export const documentChecklistItemSchema = z.object({
  itemId: z.string().min(1),
  label: z.string().min(1),
  status: z.enum(['Missing', 'Received', 'Verified', 'Sent for signature', 'Signed', 'Acknowledged']),
  /** Whether this item's real file bytes are stored and can be fetched from `GET /applications/:id/documents/:itemId/file`. */
  downloadable: z.boolean(),
  /** Last time loan operations followed up on this item via `PATCH /applications/:id/documents/:itemId/resend`; `null` until the first resend. */
  remindedAt: z.string().nullable(),
})
export type DocumentChecklistItem = z.infer<typeof documentChecklistItemSchema>

/** DOC-4's real "Documents and signing" status screen. */
export const signingQueueItemSchema = z.object({
  id: z.string().min(1),
  borrowerName: z.string().min(1),
  productCode: z.string().min(1),
  amount: z.number().int(),
  tenor: z.number().int(),
  documents: z.array(documentChecklistItemSchema),
})
export type SigningQueueItem = z.infer<typeof signingQueueItemSchema>
export const signingQueueResponseSchema = z.array(signingQueueItemSchema)
export type SigningQueueResponse = z.infer<typeof signingQueueResponseSchema>

export const resendSignatureRequestResponseSchema = z.discriminatedUnion('ok', [
  z.object({ ok: z.literal(true), remindedAt: z.string() }),
  z.object({ ok: z.literal(false), error: z.string() }),
])
export type ResendSignatureRequestResponse = z.infer<typeof resendSignatureRequestResponseSchema>

/** Simulated (DEC-3) - separate from `decision`, which stays immutable. See design.md of `bank-statement-analysis`. */
export const bankStatementAnalysisSchema = z.object({
  estimatedMonthlySalaryCredit: z.number().int(),
  monthsOfCoverage: z.number().int(),
  recurringObligations: z.number().int(),
  averageDailyBalance: z.number().int(),
  returnedItemsCount: z.number().int(),
  recommendedAmount: z.number().int(),
})
export type BankStatementAnalysis = z.infer<typeof bankStatementAnalysisSchema>

export const borrowerProfileSchema = z.object({
  bureauScore: z.number().int(),
  tradeLines: z.number().int(),
  utilisationPct: z.number().int().min(0).max(100),
  delinquencies: z.number().int(),
  depositBalance: z.number().int(),
  monthlyInflows: z.number().int(),
  existingLoans: z.number().int(),
  governmentIdMasked: z.string().min(1),
})
export type BorrowerProfileView = z.infer<typeof borrowerProfileSchema>

export const staffApplicationDetailSchema = z.object({
  id: z.string().min(1),
  tenantId: z.string().min(1),
  borrowerId: z.string().min(1),
  productCode: z.string().min(1),
  amount: z.number().int(),
  tenor: z.number().int(),
  income: z.number().int(),
  obligations: z.number().int(),
  purpose: z.string().min(1),
  stage: z.string().min(1),
  decision: z.unknown(),
  createdAt: z.string().min(1),
  assigneeId: z.string().min(1).nullable(),
  slaHoursLeft: z.number().nullable(),
  infoRequestItems: z.array(z.string().min(1)).nullable(),
  infoRequestMessage: z.string().min(1).nullable(),
  recommendation: recommendationSchema.nullable(),
  aiRecommendation: aiRecommendationSchema.nullable(),
  reviewerId: z.string().min(1).nullable(),
  declineReasonCode: z.string().min(1).nullable(),
  decidedAt: z.string().min(1).nullable(),
  consents: z.array(z.object({
    kind: z.string().min(1),
    capturedAt: z.string().min(1),
    termsVersion: z.string().min(1),
  })),
  history: z.array(activityEventSchema),
  documents: z.array(documentChecklistItemSchema),
  bankStatementAnalysis: bankStatementAnalysisSchema.nullable(),
  borrowerProfile: borrowerProfileSchema.nullable(),
})
export type StaffApplicationDetail = z.infer<typeof staffApplicationDetailSchema>

export const governmentIdResponseSchema = z.object({
  governmentId: z.string().min(1),
})
export type GovernmentIdResponse = z.infer<typeof governmentIdResponseSchema>

export const decideApplicationRequestSchema = z.object({
  decision: z.enum(["approve", "decline"]),
  reasonCode: z.string().min(1).optional(),
})
export type DecideApplicationRequest = z.infer<typeof decideApplicationRequestSchema>

export const decideApplicationSuccessSchema = z.union([
  z.object({ ok: z.literal(true), stage: z.literal("Offer"), monthlyPayment: z.number().int() }),
  z.object({ ok: z.literal(true), stage: z.literal("Declined") }),
])
export type DecideApplicationSuccess = z.infer<typeof decideApplicationSuccessSchema>

export const decideApplicationErrorSchema = z.object({
  ok: z.literal(false),
  error: z.string().min(1),
})
export type DecideApplicationError = z.infer<typeof decideApplicationErrorSchema>

export const decideApplicationResponseSchema = z.union([decideApplicationSuccessSchema, decideApplicationErrorSchema])
export type DecideApplicationResponse = DecideApplicationSuccess | DecideApplicationError

export const pickApplicationResponseSchema = z.union([
  z.object({ ok: z.literal(true) }),
  z.object({ ok: z.literal(false), error: z.string().min(1) }),
])
export type PickApplicationResponse = z.infer<typeof pickApplicationResponseSchema>

export const requestInfoRequestSchema = z.object({
  items: z.array(z.string().min(1)).min(1),
  message: z.string().min(1),
})
export type RequestInfoRequest = z.infer<typeof requestInfoRequestSchema>

export const requestInfoResponseSchema = z.union([
  z.object({ ok: z.literal(true) }),
  z.object({ ok: z.literal(false), error: z.string().min(1) }),
])
export type RequestInfoResponse = z.infer<typeof requestInfoResponseSchema>

export const resolveInfoResponseSchema = z.union([
  z.object({ ok: z.literal(true) }),
  z.object({ ok: z.literal(false), error: z.string().min(1) }),
])
export type ResolveInfoResponse = z.infer<typeof resolveInfoResponseSchema>

export const recommendApplicationRequestSchema = z.object({
  decision: z.enum(["approve", "counter", "decline"]),
  amount: z.number().int().positive().nullable().optional(),
  tenor: z.number().int().positive(),
  reasonCode: z.string().min(1).optional(),
  note: z.string().min(1).optional(),
})
export type RecommendApplicationRequest = z.infer<typeof recommendApplicationRequestSchema>

export const recommendApplicationResponseSchema = z.union([
  z.object({
    ok: z.literal(true),
    stage: z.literal("Approval"),
    overrideLevel: z.enum(["above", "below"]).nullable(),
  }),
  z.object({ ok: z.literal(false), error: z.string().min(1) }),
])
export type RecommendApplicationResponse = z.infer<typeof recommendApplicationResponseSchema>

export const returnToOfficerResponseSchema = z.union([
  z.object({ ok: z.literal(true) }),
  z.object({ ok: z.literal(false), error: z.string().min(1) }),
])
export type ReturnToOfficerResponse = z.infer<typeof returnToOfficerResponseSchema>

/** Tenant-wide team KPIs for the real approvals queue - never per-approver. See design.md of `real-approvals-queue`. */
export const approvalsSummarySchema = z.object({
  waitingOnMe: z.number().int().nonnegative(),
  decidedToday: z.number().int().nonnegative(),
  overridesThisWeek: z.number().int().nonnegative(),
  medianMinutesToDecide: z.number().nonnegative().nullable(),
})
export type ApprovalsSummaryResponse = z.infer<typeof approvalsSummarySchema>

export const approvePreviewResponseSchema = z.union([
  z.object({ ok: z.literal(true), monthlyPayment: z.number().int() }),
  z.object({ ok: z.literal(false), error: z.string().min(1) }),
])
export type ApprovePreviewResponse = z.infer<typeof approvePreviewResponseSchema>

/** BKG-1's pre-booking checklist, read-only - real checks, shown before the user ever clicks submit. */
export const bookingChecklistResponseSchema = z.union([
  z.object({
    ok: z.literal(true),
    items: z.array(z.object({
      label: z.string().min(1),
      pass: z.boolean(),
      value: z.string().min(1),
    })),
  }),
  z.object({ ok: z.literal(false), error: z.string().min(1) }),
])
export type BookingChecklistResponse = z.infer<typeof bookingChecklistResponseSchema>

/** WF-11's "Segregation of duties screen": blocked self-approval attempts (from the audit log) plus every clean maker-checker pair (derived from already-decided applications). */
export const segregationOfDutiesResponseSchema = z.object({
  blockedAttempts: z.array(
    z.object({
      applicationId: z.string().min(1),
      actorId: z.string().min(1),
      actorEmail: z.string().min(1),
      at: z.string().min(1),
    }),
  ),
  cleanPairs: z.array(
    z.object({
      applicationId: z.string().min(1),
      recommendedBy: z.string().min(1),
      decidedBy: z.string().min(1),
      outcome: z.enum(['Offer', 'Declined']),
      decidedAt: z.string().min(1),
    }),
  ),
})
export type SegregationOfDutiesResponse = z.infer<typeof segregationOfDutiesResponseSchema>

/** BKG-4's exceptions queue: `Booking`-stage applications currently carrying a recorded core-banking failure. */
export const bookingExceptionItemSchema = z.object({
  applicationId: z.string().min(1),
  productCode: z.string().min(1),
  amount: z.number().int(),
  tenor: z.number().int(),
  idempotencyKey: z.string().min(1),
  failureReason: z.string().min(1),
  attempts: z.number().int().min(0),
})
export type BookingExceptionItem = z.infer<typeof bookingExceptionItemSchema>

export const bookingExceptionListResponseSchema = z.array(bookingExceptionItemSchema)
export type BookingExceptionListResponse = z.infer<typeof bookingExceptionListResponseSchema>

/** BKG-4's reconciliation view: live-computed booking/core-banking counts, never cached. */
export const bookingReconciliationResponseSchema = z.object({
  bookingsSent: z.number().int().min(0),
  accountsConfirmed: z.number().int().min(0),
  openExceptions: z.number().int().min(0),
  duplicatesDetected: z.number().int().min(0),
})
export type BookingReconciliationResponse = z.infer<typeof bookingReconciliationResponseSchema>

/** CMP-2's "every consent in one place": tenant-wide, compliance-only, newest-first. */
export const consentRecordSchema = z.object({
  id: z.string().min(1),
  kind: z.enum(['credit_check', 'data_processing', 'terms']),
  termsVersion: z.string().min(1),
  capturedAt: z.string().min(1),
  channel: z.enum(['digital', 'branch']),
  applicationId: z.string().min(1),
  productCode: z.string().min(1),
  borrowerId: z.string().min(1),
  /** Empty when no matching borrower record exists (orphaned data), never caller-supplied. */
  borrowerEmail: z.string(),
})
export type ConsentRecord = z.infer<typeof consentRecordSchema>

export const consentRecordsResponseSchema = z.array(consentRecordSchema)
export type ConsentRecordsResponse = z.infer<typeof consentRecordsResponseSchema>

export const uploadDocumentResponseSchema = z.union([
  z.object({ ok: z.literal(true), checklist: z.array(documentChecklistItemSchema) }),
  z.object({ ok: z.literal(false), error: z.string().min(1) }),
])
export type UploadDocumentResponse = z.infer<typeof uploadDocumentResponseSchema>

export const verifyDocumentResponseSchema = z.union([
  z.object({ ok: z.literal(true), checklist: z.array(documentChecklistItemSchema) }),
  z.object({ ok: z.literal(false), error: z.string().min(1) }),
])
export type VerifyDocumentResponse = z.infer<typeof verifyDocumentResponseSchema>

/** A borrower accepting their own `Offer`-stage application's terms (DOC-4). */
export const acceptOfferRequestSchema = z.object({
  acknowledged: z.boolean(),
})
export type AcceptOfferRequest = z.infer<typeof acceptOfferRequestSchema>

export const acceptOfferResponseSchema = z.union([
  z.object({ ok: z.literal(true), checklist: z.array(documentChecklistItemSchema) }),
  z.object({ ok: z.literal(false), error: z.string().min(1) }),
])
export type AcceptOfferResponse = z.infer<typeof acceptOfferResponseSchema>

/** SIMULATED e-signature (DOC-4) - no real signature image or crypto, just a typed name and an agreement checkbox. */
export const signDocumentsRequestSchema = z.object({
  typedName: z.string().min(1),
  agree: z.boolean(),
})
export type SignDocumentsRequest = z.infer<typeof signDocumentsRequestSchema>

export const signDocumentsResponseSchema = z.union([
  z.object({ ok: z.literal(true), stage: z.literal('Booking'), checklist: z.array(documentChecklistItemSchema) }),
  z.object({ ok: z.literal(false), error: z.string().min(1) }),
])
export type SignDocumentsResponse = z.infer<typeof signDocumentsResponseSchema>

const gradeSchema = z.enum(["A", "B", "C", "D", "E"])

export const analyzeBankStatementResponseSchema = z.union([
  z.object({ ok: z.literal(true), analysis: bankStatementAnalysisSchema }),
  z.object({ ok: z.literal(false), error: z.string().min(1) }),
])
export type AnalyzeBankStatementResponse = z.infer<typeof analyzeBankStatementResponseSchema>

export const tenantConfigResponseSchema = z.object({
  killSwitch: z.boolean(),
  bureauDown: z.boolean(),
  coreBankingDown: z.boolean(),
  approverAmountLimit: z.number().int().positive(),
  approverGrades: z.array(gradeSchema).min(1),
})
export type TenantConfigResponse = z.infer<typeof tenantConfigResponseSchema>

export const updateTenantConfigRequestSchema = z.object({
  killSwitch: z.boolean().optional(),
  bureauDown: z.boolean().optional(),
  coreBankingDown: z.boolean().optional(),
  approverAmountLimit: z.number().int().positive().optional(),
  approverGrades: z.array(gradeSchema).min(1).optional(),
})
export type UpdateTenantConfigRequest = z.infer<typeof updateTenantConfigRequestSchema>

/** BKG-2: submits a `Booking`-stage application for booking (`ops` role). */
export const submitBookingRequestSchema = z.object({
  idempotencyKey: z.string().min(1),
})
export type SubmitBookingRequest = z.infer<typeof submitBookingRequestSchema>

export const submitBookingResponseSchema = z.union([
  z.object({ ok: z.literal(true), stage: z.literal("Pending checker") }),
  z.object({ ok: z.literal(false), error: z.string().min(1) }),
])
export type SubmitBookingResponse = z.infer<typeof submitBookingResponseSchema>

/** BKG-2: a different user (`opssup` role) checks a submitted booking. */
export const checkBookingResponseSchema = z.union([
  z.object({ ok: z.literal(true), stage: z.literal("Disbursed"), loanNo: z.string().min(1) }),
  z.object({ ok: z.literal(false), error: z.string().min(1) }),
])
export type CheckBookingResponse = z.infer<typeof checkBookingResponseSchema>

/** A real, read-only view of the approver's current delegated authority - see `configurable-approval-matrix`. */
export const approvalAuthorityResponseSchema = z.object({
  approverAmountLimit: z.number().int().positive(),
  approverGrades: z.array(gradeSchema).min(1),
})
export type ApprovalAuthorityResponse = z.infer<typeof approvalAuthorityResponseSchema>

/** A real, read-only view of whether the kill switch or a bureau outage is forcing manual review - see the Decisioning dashboard, DEC-7. */
export const decisioningStatusResponseSchema = z.object({
  killSwitch: z.boolean(),
  bureauDown: z.boolean(),
})
export type DecisioningStatusResponse = z.infer<typeof decisioningStatusResponseSchema>

/**
 * The one seeded checklist for requesting information from a borrower -
 * single source of truth for both apps/api's `@IsIn` validation whitelist
 * and apps/backoffice's real (not simulated) request-info checklist UI, so
 * the two can never silently drift apart. Labels lifted verbatim from the
 * simulated console's own `INFO_ITEMS` (apps/backoffice/src/mock/actions/
 * cases.ts) at the time this was written.
 */
export const INFO_REQUEST_ITEMS = [
  ["ri1", "Bank statements, last 3 months"],
  ["ri2", "Certificate of employment"],
  ["ri3", "Latest income tax return"],
] as const
export const INFO_REQUEST_ITEM_IDS = INFO_REQUEST_ITEMS.map(([id]) => id)

/** The one info-request item `bank-statement-analysis` triggers a simulated analysis for. */
export const BANK_STATEMENT_ITEM_ID = "ri1"

/**
 * The seeded, fixed reason-code list for an officer's recommendation that
 * differs from the AI's own - single source of truth for both apps/api's
 * validation whitelist and apps/backoffice's real recommend-a-decision UI,
 * same reasoning as `INFO_REQUEST_ITEMS` above. Lifted verbatim from the
 * simulated console's own `REASON_CODES` (apps/backoffice/src/mock/
 * constants.ts) at the time this was written.
 */
export const OVERRIDE_REASON_CODES = [
  "Verified income supports a higher amount",
  "Strong deposit relationship with Kalinaw",
  "Additional documents reduce risk",
  "Policy exception approved by credit policy",
  "Risk higher than the score suggests",
  "Lower amount keeps repayments affordable",
] as const

/**
 * CMP-1's real, tenant-wide, append-only audit trail (`apps/api/src/
 * audit-log`). `detail` is deliberately free-form (`z.record(z.string(), z.unknown())`)
 * - every action that calls `AuditLogService.record()` writes its own shape
 * there (e.g. `{applicationId}`, `{loanNo, applicationId}`,
 * `{method, path, requiredRoles}` for a permission refusal) and this schema
 * only needs to validate that a row's envelope is well-formed, not any one
 * action's own payload shape.
 */
export const auditLogListItemSchema = z.object({
  id: z.string().min(1),
  action: z.string().min(1),
  actorId: z.string().min(1),
  actorEmail: z.string().min(1),
  actorRole: z.string().min(1),
  // Not `.min(1)`: `AuditLogEntity.reason` is a plain, unconstrained string
  // column - every current call site happens to pass a real reason code,
  // but nothing backend-side guarantees that, so this schema shouldn't
  // claim a stricter invariant than the entity itself enforces.
  reason: z.string(),
  detail: z.record(z.string(), z.unknown()),
  createdAt: z.string().min(1),
})
export type AuditLogListItem = z.infer<typeof auditLogListItemSchema>

export const auditLogListResponseSchema = z.array(auditLogListItemSchema)
export type AuditLogListResponse = z.infer<typeof auditLogListResponseSchema>
