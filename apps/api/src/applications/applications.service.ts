import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import {
  Between,
  DataSource,
  In,
  IsNull,
  Not,
  QueryFailedError,
  Repository,
} from 'typeorm';
import {
  aiRecommendation,
  disclosure,
  formatGovernmentId,
  formatPeso,
  maskGovernmentId,
  monthlyPayment,
  simulateBankStatementAnalysis,
  simulateDecision,
  simulateGovernmentIdNumber,
  simulateNewBorrowerProfile,
  type AiRecommendation,
  type BankStatementAnalysis,
  type Disclosure,
  type DecisionInput,
  type DecisionRecord,
  type Grade,
  type Outcome,
} from '@aim-ready/core';

import { ApplicationDraftEntity } from './application-draft.entity';
import { BorrowerProfileEntity } from './borrower-profile.entity';
import {
  ApplicationEntity,
  type ApplicationStage,
  type BookingState,
  type DocumentItem,
  type Recommendation,
} from './application.entity';
import {
  ConsentEntity,
  type ConsentChannel,
  type ConsentKind,
} from './consent.entity';
import { AuditLogService } from '../audit-log/audit-log.service';
import { TenantConfigService } from '../tenant-config/tenant-config.service';
import {
  CoreBankingService,
  type LoanAccount,
  type ScheduleRow,
  type Transaction,
} from '../core-banking/core-banking.service';
import { UserEntity } from '../users/user.entity';
import { DocumentStorageService } from './document-storage.service';
import {
  DocumentTemplateService,
  type ClosingDocumentInput,
} from './document-template.service';
import { DocumentSigningService } from './document-signing.service';
import type { CreateApplicationDto } from './dto/create-application.dto';
import type { CreateBranchApplicationDto } from './dto/create-branch-application.dto';
import {
  TEAM_QUEUE_STAGES,
  type ListApplicationsDto,
} from './dto/list-applications.dto';
import type { DecideApplicationDto } from './dto/decide-application.dto';
import type { RequestInfoDto } from './dto/request-info.dto';
import type { RecommendApplicationDto } from './dto/recommend-application.dto';
import type { AcceptOfferDto } from './dto/accept-offer.dto';
import type { EstimateDto } from './dto/estimate.dto';
import type { SignDocumentsDto } from './dto/sign-documents.dto';
import type { SubmitBookingDto } from './dto/submit-booking.dto';
import type { SaveApplicationDraftDto } from './dto/save-application-draft.dto';
import {
  PRODUCTS,
  POLICY,
  ACCEPTED_DOCUMENT_TYPES,
  BANK_STATEMENT_ITEM_ID,
  DECLINE_REASON_CODES,
  DOCUMENT_SIZE_LIMIT_MB,
  GRADE_RATE,
  OVERRIDE_REASON_CODES,
  OVERRIDE_THRESHOLD,
  requiredClosingDocumentItems,
  requiredDocumentItems,
  SLA_HOURS,
  type ProductCode,
} from './policy';

const TERMS_VERSION = 'v3.2';
/**
 * `Documentation`/`Booking`/`Pending checker` are included so `create()`'s
 * duplicate-open-application check still treats an application mid-closing
 * or mid-booking as open (a borrower can't start a second application for
 * the same product while an earlier one hasn't reached a terminal stage
 * yet). This is an allowlist, not a terminal-stage denylist - a new open
 * stage must be added here explicitly (see `real-booking-and-disbursement`'s
 * design.md: the proposal-verifier caught this exact gap once already).
 */
const OPEN_STAGES: ApplicationStage[] = [
  'Review',
  'Info requested',
  'Approval',
  'Offer',
  'Documentation',
  'Booking',
  'Pending checker',
];
const CLOSING_SIGNATURE_ITEM_IDS = ['loan-agreement', 'promissory-note'];
const POSTGRES_UNIQUE_VIOLATION = '23505';
const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * `email`/`role` are optional because most callers only ever need
 * `sub`/`tenantId` for ownership scoping - `decide()` is the one caller that
 * also needs them, to write a real actor identity onto the audit-log entry
 * it records when it blocks a self-approval (WF-11).
 */
export type SessionUser = {
  sub: string;
  tenantId: string;
  email?: string;
  role?: string;
};

/**
 * Structurally compatible with (but more precise than) `@aim-ready/contracts`'
 * `CreateApplicationResponse` - that package types `decision` as `unknown`
 * rather than depending on `@aim-ready/core` for the real `DecisionRecord`
 * type (ADR-0002 keeps the two packages from depending on each other).
 * apps/api itself has no such restriction, so this service keeps the
 * concrete type for its own callers and tests.
 */
export type CreateApplicationResult =
  | { ok: true; applicationId: string; decision: DecisionRecord }
  | { ok: false; error: string };

/**
 * INT-1's real pre-application calculator. Stateless and unauthenticated -
 * no grade exists before an application is scored, so the figure uses
 * `GRADE_RATE.C` (mid-tier) as a fixed, honestly-labeled illustrative rate,
 * never a per-applicant real one. See `real-loan-calculator`'s design.md.
 */
export type EstimateResult =
  { ok: true; monthlyPayment: number } | { ok: false; error: string };

export type StaffApplicationListItem = {
  id: string;
  applicantName: string;
  productCode: string;
  amount: number;
  tenor: number;
  stage: ApplicationStage;
  outcome: Outcome;
  grade: Grade | null;
  assigneeId: string | null;
  referralReason: string;
  slaHoursLeft: number | null;
};

/** Real counts behind WF-1's queue-screen KPI tiles. */
export type QueueCounts = {
  mine: number;
  team: number;
  unassigned: number;
  pastSla: number;
  bankWideOpen: number;
};

/**
 * Deliberately narrower than `StaffApplicationListItem` - no score, grade,
 * rules, reviewerId, ruleSetVersion, or modelVersion. See
 * `findMineForBorrower()`.
 */
export type BorrowerApplicationListItem = {
  id: string;
  productCode: string;
  amount: number;
  tenor: number;
  stage: ApplicationStage;
  outcome: Outcome;
  declineReasonCode: string | null;
  createdAt: Date;
};

export type RequestInfoResult = { ok: true } | { ok: false; error: string };
export type ResolveInfoResult = { ok: true } | { ok: false; error: string };

export type DecideApplicationResult =
  | { ok: true; stage: 'Offer'; monthlyPayment: number }
  | { ok: true; stage: 'Declined' }
  | { ok: false; error: string };

export type BlockedSelfApproval = {
  applicationId: string;
  actorId: string;
  actorEmail: string;
  at: string;
};

export type CleanMakerCheckerPair = {
  applicationId: string;
  recommendedBy: string;
  decidedBy: string;
  outcome: 'Offer' | 'Declined';
  decidedAt: string;
};

/** BKG-4's exceptions queue: a `Booking`-stage application currently carrying a recorded core-banking failure. */
export type BookingExceptionItem = {
  applicationId: string;
  productCode: string;
  amount: number;
  tenor: number;
  idempotencyKey: string;
  failureReason: string;
  attempts: number;
};

/** BKG-4's reconciliation view: live-computed counts, never cached. */
export type BookingReconciliationView = {
  bookingsSent: number;
  accountsConfirmed: number;
  openExceptions: number;
  duplicatesDetected: number;
};

/**
 * WF-11's own "Segregation of duties screen": every blocked self-approval
 * attempt (read from the audit log's `self_approval_blocked` entries - see
 * `decide()`'s own write) plus every clean maker-checker pair (derived
 * read-only from already-persisted application fields - `recommendation.by`
 * vs. `reviewerId`/`decidedAt` - never its own audit-log write, since every
 * decided application already records this; see design.md of
 * `segregation-of-duties-screen`).
 */
export type SegregationOfDutiesView = {
  blockedAttempts: BlockedSelfApproval[];
  cleanPairs: CleanMakerCheckerPair[];
};

export type ConsentRecordView = {
  id: string;
  kind: ConsentKind;
  termsVersion: string;
  capturedAt: string;
  channel: ConsentChannel;
  applicationId: string;
  productCode: string;
  borrowerId: string;
  borrowerEmail: string;
};

/** DOC-4's real "Documents and signing" status screen - see `signingQueue()`. */
export type SigningQueueItem = {
  id: string;
  borrowerName: string;
  productCode: string;
  amount: number;
  tenor: number;
  documents: DocumentChecklistItem[];
};

/** See `resendSignatureRequest()`. */
export type ResendSignatureRequestResult =
  { ok: true; remindedAt: string } | { ok: false; error: string };

/**
 * `netProceeds`/`effectiveRatePct` are disclosure math, not core-banking
 * adapter data - see `loanForBorrower()`'s own doc comment.
 */
export type LoanView = {
  account: LoanAccount;
  schedule: ScheduleRow[];
  transactions: Transaction[];
  netProceeds: number;
  effectiveRatePct: number;
};

/**
 * Tenant-wide, not per-approver - there is no per-approver assignment field
 * on `ApplicationEntity` (unlike the officer's `assigneeId`), so these are
 * team-level KPIs, consistent with every other team-level KPI already in
 * this codebase (SLA watch, Reports). See design.md of
 * `real-approvals-queue`.
 */
export type ApprovalsSummary = {
  waitingOnMe: number;
  decidedToday: number;
  overridesThisWeek: number;
  medianMinutesToDecide: number | null;
};

export type ApprovePreviewResult =
  { ok: true; monthlyPayment: number } | { ok: false; error: string };

export type DocumentChecklistItem = {
  itemId: string;
  label: string;
  status:
    | 'Missing'
    | 'Received'
    | 'Verified'
    | 'Sent for signature'
    | 'Signed'
    | 'Acknowledged';
  /** Whether this item's real file bytes are stored and can be fetched via `downloadDocument()`. */
  downloadable: boolean;
  /** Last time loan operations followed up on this item - see `resendSignatureRequest()`. */
  remindedAt: string | null;
};

export type AcceptOfferResult =
  | { ok: true; checklist: DocumentChecklistItem[] }
  | { ok: false; error: string };

export type SignClosingDocumentsResult =
  | { ok: true; stage: 'Booking'; checklist: DocumentChecklistItem[] }
  | { ok: false; error: string };

export type SubmitBookingResult =
  { ok: true; stage: 'Pending checker' } | { ok: false; error: string };

export type BookingChecklistItem = {
  label: string;
  pass: boolean;
  value: string;
};

export type BookingChecklistResult =
  { ok: true; items: BookingChecklistItem[] } | { ok: false; error: string };

export type CheckBookingResult =
  | { ok: true; stage: 'Disbursed'; loanNo: string }
  | { ok: false; error: string };

export type UploadDocumentResult =
  | { ok: true; checklist: DocumentChecklistItem[] }
  | { ok: false; error: string };

export type VerifyDocumentResult =
  | { ok: true; checklist: DocumentChecklistItem[] }
  | { ok: false; error: string };

export type AnalyzeBankStatementResult =
  { ok: true; analysis: BankStatementAnalysis } | { ok: false; error: string };

export type PickApplicationResult = { ok: true } | { ok: false; error: string };

export type RecommendApplicationResult =
  | { ok: true; stage: 'Approval'; overrideLevel: 'above' | 'below' | null }
  | { ok: false; error: string };

export type ReturnToOfficerResult = { ok: true } | { ok: false; error: string };

export type StaffApplicationDetail = {
  id: string;
  tenantId: string;
  borrowerId: string;
  productCode: string;
  amount: number;
  tenor: number;
  income: number;
  obligations: number;
  purpose: string;
  stage: ApplicationStage;
  decision: DecisionRecord;
  createdAt: Date;
  assigneeId: string | null;
  slaHoursLeft: number | null;
  infoRequestItems: string[] | null;
  infoRequestMessage: string | null;
  recommendation: Recommendation | null;
  aiRecommendation: AiRecommendation | null;
  reviewerId: string | null;
  declineReasonCode: string | null;
  decidedAt: Date | null;
  consents: { kind: ConsentKind; capturedAt: Date; termsVersion: string }[];
  history: ActivityEvent[];
  documents: DocumentChecklistItem[];
  bankStatementAnalysis: BankStatementAnalysis | null;
  borrowerProfile: BorrowerProfileView | null;
};

/**
 * WF-4's bureau-detail and internal-relationship data, shown alongside the
 * decision on the staff detail screen - never cached or re-derived
 * independently of `BorrowerProfileEntity`, the one real source for it.
 * The government ID is always masked here; `revealGovernmentId()` is the
 * only path to the real, unmasked value.
 */
export type BorrowerProfileView = {
  bureauScore: number;
  tradeLines: number;
  utilisationPct: number;
  delinquencies: number;
  depositBalance: number;
  monthlyInflows: number;
  existingLoans: number;
  governmentIdMasked: string;
};

/**
 * A synthesized, newest-first point on an application's timeline - never a
 * true immutable event log. Derived entirely from fields the application
 * (and its consents) already carry for their own reasons; several of those
 * fields are overwritten or cleared by later actions (`recommendation` by
 * `returnToOfficer()`, `infoRequestItems`/`infoRequestMessage` by
 * `resolveInfo()`, `stageEnteredAt` by every stage transition), so an action
 * whose fields were since overwritten simply does not appear here. See
 * design.md of `real-case-activity-history` for why this is an accepted,
 * named limitation rather than a gap to silently work around.
 */
export type ActivityEvent = { at: Date; what: string; who: string | null };

/**
 * `stageEnteredAt` is only ever safe to read as a history entry for the
 * application's CURRENT stage - for any other stage it could belong to a
 * later, unrelated transition that overwrote it. `Info requested` is the
 * one case so far where that current-stage reading is meaningful: an
 * active information request has no timestamp of its own anywhere else.
 */
function activityHistory(
  application: ApplicationEntity,
  consents: { kind: ConsentKind; capturedAt: Date }[],
): ActivityEvent[] {
  const events: ActivityEvent[] = [
    {
      at: application.createdAt,
      what: 'Application submitted',
      who: application.borrowerId,
    },
    ...consents.map((c) => ({
      at: c.capturedAt,
      what: `Consent captured: ${c.kind}`,
      who: application.borrowerId,
    })),
  ];
  if (application.assigneeId && application.assignedAt) {
    events.push({
      at: application.assignedAt,
      what: 'Picked for review',
      who: application.assigneeId,
    });
  }
  if (application.recommendation) {
    events.push({
      at: new Date(application.recommendation.recommendedAt),
      what: `Recommended: ${application.recommendation.decision}`,
      who: application.recommendation.by,
    });
  }
  if (application.decidedAt) {
    events.push({
      at: application.decidedAt,
      what: application.declineReasonCode ? 'Declined' : 'Approved',
      who: application.reviewerId,
    });
  }
  if (application.stage === 'Info requested' && application.stageEnteredAt) {
    events.push({
      at: application.stageEnteredAt,
      what: 'Information requested from borrower',
      who: null,
    });
  }
  if (application.stage === 'Documentation' && application.stageEnteredAt) {
    events.push({
      at: application.stageEnteredAt,
      what: 'Offer accepted; closing documents sent for signature',
      who: application.borrowerId,
    });
  }
  if (application.stage === 'Booking' && application.stageEnteredAt) {
    events.push({
      at: application.stageEnteredAt,
      what: 'Closing documents signed',
      who: application.borrowerId,
    });
  }
  return events.sort((a, b) => b.at.getTime() - a.at.getTime());
}

/**
 * Hours left in `stage` against its seeded SLA duration, or `null` when the
 * stage has none (terminal stages) or `stageEnteredAt` is unset (shouldn't
 * happen for a real row, but defensive since the column is nullable).
 * Computed on read, never stored - a persisted value would go stale the
 * instant it's read.
 */
function slaHoursLeft(
  stage: ApplicationStage,
  stageEnteredAt: Date | null,
): number | null {
  const budget = SLA_HOURS[stage];
  if (budget === undefined || !stageEnteredAt) return null;
  const elapsedHours =
    (Date.now() - stageEnteredAt.getTime()) / (1000 * 60 * 60);
  return Math.round(budget - elapsedHours);
}

export type ApplicationDraftFields = {
  amount: number | null;
  tenor: number | null;
  income: number | null;
  obligations: number | null;
  purpose: string | null;
  consentCredit: boolean | null;
  consentData: boolean | null;
  consentTerms: boolean | null;
};

const DRAFT_EXPIRY_DAYS = 30;

/**
 * Computed on read, same principle as `slaHoursLeft()` - never swept by a
 * background job (none exists in this codebase). Measured from
 * `updatedAt`, not `createdAt`: an actively-edited draft's clock resets on
 * every autosave.
 */
function isDraftExpired(updatedAt: Date): boolean {
  const ageMs = Date.now() - updatedAt.getTime();
  return ageMs > DRAFT_EXPIRY_DAYS * 24 * 60 * 60 * 1000;
}

const KYC_VALIDITY_MONTHS = 12;

/**
 * BKG-1's pre-booking KYC-validity checklist condition: a borrower's
 * registration (the one real moment eKYC conceptually happens today - no
 * real re-verification flow exists) must be within the last 12 months.
 * `setMonth` avoids a fixed days-per-month approximation, but can still
 * roll a day-31 (or Feb-29) registration into the following month on the
 * rare "now" it lands on a shorter month - widening the valid window by
 * up to a day in that case, never narrowing it. Accepted as negligible
 * given this is already a documented approximation (registration time
 * standing in for a real KYC-verification event), not a precision
 * guarantee.
 */
function isKycValid(registeredAt: Date): boolean {
  const cutoff = new Date();
  cutoff.setMonth(cutoff.getMonth() - KYC_VALIDITY_MONTHS);
  return registeredAt.getTime() >= cutoff.getTime();
}

function toDraftFields(row: ApplicationDraftEntity): ApplicationDraftFields {
  return {
    amount: row.amount,
    tenor: row.tenor,
    income: row.income,
    obligations: row.obligations,
    purpose: row.purpose,
    consentCredit: row.consentCredit,
    consentData: row.consentData,
    consentTerms: row.consentTerms,
  };
}

@Injectable()
export class ApplicationsService {
  private readonly logger = new Logger(ApplicationsService.name);

  constructor(
    @InjectRepository(ApplicationEntity)
    private readonly applications: Repository<ApplicationEntity>,
    @InjectRepository(ConsentEntity)
    private readonly consents: Repository<ConsentEntity>,
    @InjectRepository(BorrowerProfileEntity)
    private readonly profiles: Repository<BorrowerProfileEntity>,
    @InjectRepository(UserEntity)
    private readonly users: Repository<UserEntity>,
    @InjectRepository(ApplicationDraftEntity)
    private readonly drafts: Repository<ApplicationDraftEntity>,
    private readonly dataSource: DataSource,
    private readonly tenantConfig: TenantConfigService,
    private readonly auditLog: AuditLogService,
    private readonly coreBanking: CoreBankingService,
    private readonly documentStorage: DocumentStorageService,
    private readonly documentTemplates: DocumentTemplateService,
    private readonly documentSigning: DocumentSigningService,
  ) {}

  async create(
    user: SessionUser,
    dto: CreateApplicationDto,
  ): Promise<CreateApplicationResult> {
    return this.submitApplication(user.sub, user.tenantId, dto, 'digital');
  }

  /**
   * Stateless and unauthenticated - no application, draft, or any other
   * row is created. Reuses `PRODUCTS`' real limits (same values
   * `submitApplication()`'s own validation reads) and the real
   * `monthlyPayment()` calculation, with `GRADE_RATE.C` as a fixed
   * illustrative rate since no grade exists before an application is
   * scored. See `EstimateResult`.
   */
  estimate(dto: EstimateDto): EstimateResult {
    const product = PRODUCTS[dto.product];
    if (dto.amount < product.min || dto.amount > product.max) {
      return {
        ok: false,
        error: `Enter an amount between ${formatPeso(product.min)} and ${formatPeso(product.max)}.`,
      };
    }
    if (dto.tenor < product.tenorMin || dto.tenor > product.tenorMax) {
      return {
        ok: false,
        error: `Enter a term between ${product.tenorMin} and ${product.tenorMax} months.`,
      };
    }
    return {
      ok: true,
      monthlyPayment: monthlyPayment(dto.amount, dto.tenor, GRADE_RATE.C),
    };
  }

  /**
   * Autosave - upserts the caller's own draft for `product` in place (one
   * row per borrower per product, never stacked). Every field is optional
   * and unvalidated against product limits - a draft is explicitly
   * pre-validation; `submitApplication()`'s own strict checks are
   * unchanged and still the only gate a real application passes through.
   */
  async saveDraft(
    borrowerId: string,
    tenantId: string,
    product: string,
    dto: SaveApplicationDraftDto,
  ): Promise<ApplicationDraftFields> {
    if (!(product in PRODUCTS)) {
      throw new BadRequestException(`Unknown product: ${product}.`);
    }
    let row: ApplicationDraftEntity;
    try {
      row = await this.drafts.save(
        this.drafts.create({
          tenantId,
          borrowerId,
          productCode: product,
          amount: dto.amount ?? null,
          tenor: dto.tenor ?? null,
          income: dto.income ?? null,
          obligations: dto.obligations ?? null,
          purpose: dto.purpose ?? null,
          consentCredit: dto.consentCredit ?? null,
          consentData: dto.consentData ?? null,
          consentTerms: dto.consentTerms ?? null,
        }),
      );
    } catch (err) {
      this.logger.error('Draft save failed: store unreachable', err as Error);
      throw new ServiceUnavailableException('application_service_unavailable');
    }
    return toDraftFields(row);
  }

  /**
   * Resume - returns the caller's own draft for `product`, or `null` if
   * none exists or it is past its 30-day (configurable) expiry. Expiry is
   * computed on read, never swept by a background job - see
   * `isDraftExpired()`.
   */
  async getDraft(
    borrowerId: string,
    tenantId: string,
    product: string,
  ): Promise<ApplicationDraftFields | null> {
    if (!(product in PRODUCTS)) {
      throw new BadRequestException(`Unknown product: ${product}.`);
    }
    let row: ApplicationDraftEntity | null;
    try {
      row = await this.drafts.findOne({
        where: { tenantId, borrowerId, productCode: product },
      });
    } catch (err) {
      this.logger.error('Draft read failed: store unreachable', err as Error);
      throw new ServiceUnavailableException('application_service_unavailable');
    }
    if (!row || isDraftExpired(row.updatedAt)) return null;
    return toDraftFields(row);
  }

  /**
   * Shared by the borrower's own real `create()` and the branch-officer
   * `createBranchAssisted()` path (INT-2) - identical validation, decision
   * pipeline and transaction, parameterized only by which real borrower id
   * the application is filed against, and which channel it was submitted
   * on (INT-4). Never called with an id the caller doesn't already have
   * real authority over: `create()` passes the caller's own `sub`;
   * `createBranchAssisted()` passes a borrower id it just provisioned or
   * looked up itself, never one taken from request input on behalf of an
   * already-authenticated borrower caller.
   */
  private async submitApplication(
    borrowerId: string,
    tenantId: string,
    dto: CreateApplicationDto,
    channel: ConsentChannel,
    branch: string | null = null,
  ): Promise<CreateApplicationResult> {
    const missing = (
      [
        [dto.consentCredit, 'credit check consent'],
        [dto.consentData, 'data processing consent'],
        [dto.consentTerms, 'terms and conditions'],
      ] as const
    )
      .filter(([v]) => !v)
      .map(([, label]) => label);
    if (missing.length)
      return { ok: false, error: `Please provide the ${missing.join(', ')}.` };

    const product = PRODUCTS[dto.product];
    if (dto.amount < product.min || dto.amount > product.max) {
      return {
        ok: false,
        error: `Enter an amount between ${formatPeso(product.min)} and ${formatPeso(product.max)}.`,
      };
    }
    if (dto.tenor < product.tenorMin || dto.tenor > product.tenorMax) {
      return {
        ok: false,
        error: `Enter a term between ${product.tenorMin} and ${product.tenorMax} months.`,
      };
    }

    let profile: BorrowerProfileEntity | null;
    let existing: ApplicationEntity | null;
    let cfg: { killSwitch: boolean; bureauDown: boolean };
    try {
      profile = await this.profiles.findOne({
        where: { userId: borrowerId, tenantId },
      });
      existing = await this.applications.findOne({
        where: {
          tenantId,
          borrowerId,
          productCode: dto.product,
        },
        order: { createdAt: 'DESC' },
      });
      cfg = await this.tenantConfig.get(tenantId);
    } catch (err) {
      this.logger.error(
        'Application submission failed: store unreachable',
        err as Error,
      );
      throw new ServiceUnavailableException('application_service_unavailable');
    }

    if (existing && OPEN_STAGES.includes(existing.stage)) {
      return {
        ok: false,
        error: `You already have an open ${product.name.toLowerCase()} application (${existing.id}).`,
      };
    }
    if (!profile)
      return { ok: false, error: 'We could not find your borrower profile.' };

    const input: DecisionInput = {
      product: dto.product,
      amount: dto.amount,
      age: profile.age,
      sanctions: profile.sanctions,
      defaulted: profile.defaulted,
      bureau: profile.bureau,
      years: profile.yearsAsCustomer,
      dti: dto.obligations / dto.income,
      mismatch: 0,
      stable: profile.stable,
    };
    const decision = simulateDecision(input, {
      ...POLICY,
      killSwitch: cfg.killSwitch,
      bureauDown: cfg.bureauDown,
    });
    const stage: ApplicationStage =
      decision.outcome === 'approve'
        ? 'Offer'
        : decision.outcome === 'refer'
          ? 'Review'
          : 'Declined';

    try {
      const applicationId = await this.dataSource.transaction(
        async (manager) => {
          const application = await manager.save(
            manager.create(ApplicationEntity, {
              tenantId,
              borrowerId,
              productCode: dto.product,
              amount: dto.amount,
              tenor: dto.tenor,
              income: dto.income,
              obligations: dto.obligations,
              purpose: dto.purpose,
              stage,
              decision,
              stageEnteredAt: new Date(),
              branch,
            }),
          );
          const kinds: ConsentKind[] = [
            'credit_check',
            'data_processing',
            'terms',
          ];
          await manager.save(
            kinds.map((kind) =>
              manager.create(ConsentEntity, {
                applicationId: application.id,
                kind,
                termsVersion: TERMS_VERSION,
                channel,
              }),
            ),
          );
          // A submitted application is never left shadowed by a stale
          // draft a borrower could "resume" into a duplicate - cleared in
          // the same transaction, success path only.
          await manager.delete(ApplicationDraftEntity, {
            tenantId,
            borrowerId,
            productCode: dto.product,
          });
          return application.id;
        },
      );
      return { ok: true, applicationId, decision };
    } catch (err) {
      // The partial unique index (open stages only) is the real race-safe
      // enforcement of "duplicate open application" - the pre-check above
      // only shortcuts the common case. A violation here means a concurrent
      // request won the race; report the same business error, not a 503.
      if (
        err instanceof QueryFailedError &&
        (err as QueryFailedError & { code?: string }).code ===
          POSTGRES_UNIQUE_VIOLATION
      ) {
        return {
          ok: false,
          error: `You already have an open ${product.name.toLowerCase()} application.`,
        };
      }
      this.logger.error(
        'Application submission failed: store unreachable',
        err as Error,
      );
      throw new ServiceUnavailableException('application_service_unavailable');
    }
  }

  /**
   * INT-2: a branch officer captures a walk-in application for a new-to-bank
   * customer. Provisions (or, for a returning email, reuses) a real borrower
   * identity exactly the way `AuthService.register()` does - same
   * `simulateNewBorrowerProfile()` simulated eKYC/bureau/AML stand-in, same
   * one-user-plus-one-profile transaction shape - except the officer chose
   * no password on the customer's behalf, so `passwordHash` is left `null`
   * (see `MakeUserPasswordHashNullable` migration and `AuthService.login()`'s
   * refusal of a null-password account). The application itself then runs
   * through the exact same `submitApplication()` pipeline as the digital
   * channel. Every call is audit-logged against the acting officer,
   * regardless of outcome, so a provisioned-account-plus-application pair is
   * never anonymous.
   *
   * Customer-reference lookup/prefill from core banking, OCR, and the
   * income-mismatch flag are explicit non-goals this round (see design.md) -
   * this method only ever provisions a brand-new-to-this-tenant customer or
   * reuses one by exact email match, nothing fancier.
   */
  async createBranchAssisted(
    officer: SessionUser,
    dto: CreateBranchApplicationDto,
  ): Promise<CreateApplicationResult> {
    const email = dto.customerEmail.trim().toLowerCase();
    let borrowerId: string;
    try {
      const existingUser = await this.users.findOne({
        where: { tenantId: officer.tenantId, email },
      });
      if (existingUser) {
        borrowerId = existingUser.id;
      } else {
        const profileInput = simulateNewBorrowerProfile();
        borrowerId = await this.dataSource.transaction(async (manager) => {
          const saved = await manager.save(
            UserEntity,
            manager.create(UserEntity, {
              tenantId: officer.tenantId,
              email,
              passwordHash: null,
              appScope: 'borrower',
              role: 'borrower',
              name: dto.customerName,
            }),
          );
          await manager.save(
            BorrowerProfileEntity,
            manager.create(BorrowerProfileEntity, {
              userId: saved.id,
              tenantId: officer.tenantId,
              age: dto.customerAge,
              bureau: profileInput.bureau,
              yearsAsCustomer: 0,
              stable: profileInput.stable,
              sanctions: profileInput.sanctions,
              defaulted: profileInput.defaulted,
              bureauScore: profileInput.bureauScore,
              tradeLines: profileInput.tradeLines,
              utilisationPct: profileInput.utilisationPct,
              delinquencies: profileInput.delinquencies,
              depositBalance: profileInput.depositBalance,
              monthlyInflows: profileInput.monthlyInflows,
              existingLoans: profileInput.existingLoans,
              governmentIdNumber: simulateGovernmentIdNumber(saved.id),
            }),
          );
          return saved.id;
        });
      }
    } catch (err) {
      if (
        err instanceof QueryFailedError &&
        (err as QueryFailedError & { code?: string }).code ===
          POSTGRES_UNIQUE_VIOLATION
      ) {
        // Lost a race with a concurrent provision of the same email -
        // re-read rather than fail the officer's submission outright.
        const existingUser = await this.users.findOne({
          where: { tenantId: officer.tenantId, email },
        });
        if (!existingUser) throw err;
        borrowerId = existingUser.id;
      } else {
        this.logger.error(
          'Branch-assisted customer provisioning failed: store unreachable',
          err as Error,
        );
        throw new ServiceUnavailableException(
          'application_service_unavailable',
        );
      }
    }

    let officerBranch: string | null = null;
    try {
      const officerRow = await this.users.findOne({
        where: { id: officer.sub, tenantId: officer.tenantId },
      });
      officerBranch = officerRow?.branch ?? null;
    } catch (err) {
      this.logger.error(
        'Officer branch lookup failed: store unreachable',
        err as Error,
      );
      throw new ServiceUnavailableException('application_service_unavailable');
    }

    const result = await this.submitApplication(
      borrowerId,
      officer.tenantId,
      dto,
      'branch',
      officerBranch,
    );

    try {
      await this.auditLog.record({
        tenantId: officer.tenantId,
        action: 'branch_application_submitted',
        actorId: officer.sub,
        actorEmail: officer.email ?? 'unknown',
        actorRole: officer.role ?? 'unknown',
        reason: 'branch_assisted_intake',
        detail: {
          borrowerId,
          ok: result.ok,
          applicationId: result.ok ? result.applicationId : null,
        },
      });
    } catch (err) {
      this.logger.error('Audit log write failed', err as Error);
    }

    return result;
  }

  /**
   * Lets the owning borrower report a terminal stage their client-side
   * simulated bank progression reached, so the duplicate-open-application
   * check stays correct once a loan finishes (see design.md). Only a
   * legitimate transition out of an open stage is accepted - never a
   * no-op on an already-closed application, and `Disbursed` only from
   * `Offer` with an `approve` decision, matching how the client's own
   * simulation actually reaches each terminal stage.
   */
  async close(
    user: SessionUser,
    applicationId: string,
    stage: ApplicationStage,
  ): Promise<void> {
    const application = await this.applications.findOne({
      where: { id: applicationId },
    });
    // Same "not found" for a missing application and one that isn't the
    // caller's own: a 403 would let a borrower enumerate valid ids within
    // their tenant by distinguishing "exists, not yours" from "no such id".
    if (
      !application ||
      application.tenantId !== user.tenantId ||
      application.borrowerId !== user.sub
    ) {
      throw new NotFoundException();
    }
    if (!OPEN_STAGES.includes(application.stage)) {
      throw new BadRequestException('Application is already closed.');
    }
    if (stage === 'Disbursed' && application.decision.outcome !== 'approve') {
      throw new BadRequestException(
        'Only an approved application can be disbursed.',
      );
    }
    application.stage = stage;
    await this.applications.save(application);
  }

  /**
   * Staff-facing, tenant-scoped list - never includes another tenant's rows.
   * `filters.queue` narrows to the caller's own assigned applications
   * (`mine`) or to the Unassigned queue (`unassigned`, Review-stage only,
   * no assignee); omitted shows the team view (every tenant application,
   * matching the simulated console's own team-queue, which never filters
   * by owner either - see work-queues' design.md).
   */
  async findAllForTenant(
    user: SessionUser,
    filters: ListApplicationsDto,
  ): Promise<StaffApplicationListItem[]> {
    if (
      filters.queue === 'unassigned' &&
      filters.stage &&
      filters.stage !== 'Review'
    ) {
      throw new BadRequestException(
        "The unassigned queue only ever contains Review-stage applications; stage filter must be 'Review' or omitted.",
      );
    }
    if (
      filters.queue === 'team' &&
      filters.stage &&
      !TEAM_QUEUE_STAGES.includes(filters.stage)
    ) {
      throw new BadRequestException(
        `The team queue only ever contains ${TEAM_QUEUE_STAGES.join('/')}-stage applications; stage filter must be one of those or omitted.`,
      );
    }
    let rows: ApplicationEntity[];
    try {
      const branch = await this.callerBranch(user);
      // Fails closed, not open: a `branch`-role account with no branch of
      // its own recorded (misconfigured - no admin UI assigns one yet, see
      // design.md) sees nothing, rather than every other NULL-branch
      // (digital-channel) application in the tenant.
      if (user.role === 'branch' && branch === null) return [];
      rows = await this.applications.find({
        where: {
          tenantId: user.tenantId,
          stage:
            filters.queue === 'unassigned'
              ? 'Review'
              : filters.queue === 'team'
                ? (filters.stage ?? In(TEAM_QUEUE_STAGES))
                : (filters.stage ?? undefined),
          ...(filters.product ? { productCode: filters.product } : {}),
          ...(filters.queue === 'mine' ? { assigneeId: user.sub } : {}),
          ...(filters.queue === 'unassigned' ? { assigneeId: IsNull() } : {}),
          // `branch` is guaranteed non-null here (the fail-closed check
          // above already returned for a null one) - `IsNull()` is purely
          // to satisfy `FindOptionsWhere`'s typing, not reachable at runtime.
          ...(user.role === 'branch'
            ? { branch: branch === null ? IsNull() : branch }
            : {}),
        },
        order: { createdAt: 'DESC' },
      });
    } catch (err) {
      this.logger.error(
        'Application list failed: store unreachable',
        err as Error,
      );
      throw new ServiceUnavailableException('application_service_unavailable');
    }
    const applicantNames = await this.applicantNamesFor(rows);
    return rows.map((r) => ({
      id: r.id,
      applicantName: applicantNames.get(r.borrowerId) ?? 'Unknown applicant',
      productCode: r.productCode,
      amount: r.amount,
      tenor: r.tenor,
      stage: r.stage,
      outcome: r.decision.outcome,
      grade: r.decision.grade,
      assigneeId: r.assigneeId,
      referralReason: r.decision.trigger,
      slaHoursLeft: slaHoursLeft(r.stage, r.stageEnteredAt),
    }));
  }

  /**
   * The caller's own `branch`, for scoping a `branch`-role user's queue to
   * their own branch's applications - `null` for every other role (never
   * looked up for them, so this never costs an extra query outside the
   * one role that needs it).
   */
  private async callerBranch(user: SessionUser): Promise<string | null> {
    if (user.role !== 'branch') return null;
    const row = await this.users.findOne({
      where: { id: user.sub, tenantId: user.tenantId },
    });
    return row?.branch ?? null;
  }

  /** Batch-resolves borrower names for a list of applications in one query, not one lookup per row. */
  private async applicantNamesFor(
    rows: ApplicationEntity[],
  ): Promise<Map<string, string>> {
    const borrowerIds = [...new Set(rows.map((r) => r.borrowerId))];
    if (borrowerIds.length === 0) return new Map();
    const borrowers = await this.users.find({
      where: { id: In(borrowerIds) },
    });
    return new Map(borrowers.map((u) => [u.id, u.name]));
  }

  /**
   * Real counts behind WF-1's KPI tiles - mirrors `approvalsSummary()`'s own
   * count-query pattern. `pastSla` is computed in application code (not a
   * raw COUNT) because `slaHoursLeft` is derived from `stageEnteredAt` at
   * read time, not a stored column; the team-queue pool is small enough in
   * this build's scale that fetching it for this one extra pass is fine.
   */
  async queueCounts(user: SessionUser): Promise<QueueCounts> {
    let mine: number;
    let unassigned: number;
    let bankWideOpen: number;
    let teamRows: ApplicationEntity[];
    try {
      const branch = await this.callerBranch(user);
      // Fails closed, not open - see the identical guard in
      // `findAllForTenant()`.
      if (user.role === 'branch' && branch === null) {
        return { mine: 0, team: 0, unassigned: 0, pastSla: 0, bankWideOpen: 0 };
      }
      // `branch` is guaranteed non-null here (the fail-closed check above
      // already returned for a null one) - `IsNull()` is purely to satisfy
      // `FindOptionsWhere`'s typing, not reachable at runtime.
      const branchWhere =
        user.role === 'branch'
          ? { branch: branch === null ? IsNull() : branch }
          : {};
      mine = await this.applications.count({
        where: {
          tenantId: user.tenantId,
          assigneeId: user.sub,
          ...branchWhere,
        },
      });
      unassigned = await this.applications.count({
        where: {
          tenantId: user.tenantId,
          stage: 'Review',
          assigneeId: IsNull(),
          ...branchWhere,
        },
      });
      // Bank-wide, deliberately never scoped to the caller's own branch -
      // this tile is the one place a branch officer sees the whole
      // tenant's open-case volume for comparison, matching its own name.
      bankWideOpen = await this.applications.count({
        where: { tenantId: user.tenantId, stage: In(OPEN_STAGES) },
      });
      teamRows = await this.applications.find({
        where: {
          tenantId: user.tenantId,
          stage: In(TEAM_QUEUE_STAGES),
          ...branchWhere,
        },
        select: ['stage', 'stageEnteredAt'],
      });
    } catch (err) {
      this.logger.error('Queue counts failed: store unreachable', err as Error);
      throw new ServiceUnavailableException('application_service_unavailable');
    }
    const pastSla = teamRows.filter((r) => {
      const left = slaHoursLeft(r.stage, r.stageEnteredAt);
      return left !== null && left < 0;
    }).length;
    return { mine, team: teamRows.length, unassigned, pastSla, bankWideOpen };
  }

  /**
   * Borrower-facing list - deliberately narrower than `StaffApplicationListItem`:
   * no score/grade/rules/reviewerId/ruleSetVersion/modelVersion, nothing a
   * borrower shouldn't see. Scoped to the caller's own tenant AND their own
   * `borrowerId`, never just tenant-wide like the staff list.
   */
  async findMineForBorrower(
    user: SessionUser,
  ): Promise<BorrowerApplicationListItem[]> {
    let rows: ApplicationEntity[];
    try {
      rows = await this.applications.find({
        where: { tenantId: user.tenantId, borrowerId: user.sub },
        order: { createdAt: 'DESC' },
      });
    } catch (err) {
      this.logger.error(
        'Borrower application list failed: store unreachable',
        err as Error,
      );
      throw new ServiceUnavailableException('application_service_unavailable');
    }
    return rows.map((r) => ({
      id: r.id,
      productCode: r.productCode,
      amount: r.amount,
      tenor: r.tenor,
      stage: r.stage,
      outcome: r.decision.outcome,
      declineReasonCode: r.declineReasonCode,
      createdAt: r.createdAt,
    }));
  }

  /**
   * Staff-facing detail. A missing id and one belonging to another tenant
   * get the same NotFoundException, the same anti-enumeration rule `close()`
   * already applies to a borrower's own cross-tenant lookup. A malformed
   * (non-UUID) id gets the same NotFoundException too, checked before the
   * query runs - otherwise Postgres' own "invalid input syntax for type
   * uuid" error would fall into the catch block below and get misreported
   * as a store outage (503), not the 404 a bad id actually is.
   */
  async findOneForTenant(
    tenantId: string,
    id: string,
  ): Promise<StaffApplicationDetail> {
    if (!UUID_RE.test(id)) throw new NotFoundException();
    let application: ApplicationEntity | null;
    let consentRows: ConsentEntity[];
    let profile: BorrowerProfileEntity | null;
    try {
      application = await this.applications.findOne({ where: { id } });
      consentRows = application
        ? await this.consents.find({
            where: { applicationId: application.id },
          })
        : [];
      profile = application
        ? await this.profiles.findOne({
            where: { userId: application.borrowerId, tenantId },
          })
        : null;
    } catch (err) {
      this.logger.error(
        'Application detail failed: store unreachable',
        err as Error,
      );
      throw new ServiceUnavailableException('application_service_unavailable');
    }
    if (!application || application.tenantId !== tenantId) {
      throw new NotFoundException();
    }
    return {
      id: application.id,
      tenantId: application.tenantId,
      borrowerId: application.borrowerId,
      productCode: application.productCode,
      amount: application.amount,
      tenor: application.tenor,
      income: application.income,
      obligations: application.obligations,
      purpose: application.purpose,
      stage: application.stage,
      decision: application.decision,
      createdAt: application.createdAt,
      assigneeId: application.assigneeId,
      slaHoursLeft: slaHoursLeft(application.stage, application.stageEnteredAt),
      infoRequestItems: application.infoRequestItems,
      infoRequestMessage: application.infoRequestMessage,
      recommendation: application.recommendation,
      aiRecommendation: aiRecommendation(
        application.decision,
        application.amount,
        application.tenor,
        application.income,
      ),
      reviewerId: application.reviewerId,
      declineReasonCode: application.declineReasonCode,
      decidedAt: application.decidedAt,
      consents: consentRows.map((c) => ({
        kind: c.kind,
        capturedAt: c.capturedAt,
        termsVersion: c.termsVersion,
      })),
      history: activityHistory(application, consentRows),
      documents: this.checklistFor(
        profile?.stable ?? true,
        application.documents,
      ),
      bankStatementAnalysis: application.bankStatementAnalysis,
      borrowerProfile: profile
        ? {
            bureauScore: profile.bureauScore,
            tradeLines: profile.tradeLines,
            utilisationPct: profile.utilisationPct,
            delinquencies: profile.delinquencies,
            depositBalance: profile.depositBalance,
            monthlyInflows: profile.monthlyInflows,
            existingLoans: profile.existingLoans,
            governmentIdMasked: maskGovernmentId(profile.governmentIdNumber),
          }
        : null,
    };
  }

  /**
   * WF-4's "Reveal" action: the government ID masked everywhere else
   * (`findOneForTenant()`'s `borrowerProfile.governmentIdMasked`) is only
   * ever unmasked through this dedicated, audit-logged call - same
   * ownership/tenant check as `findOneForTenant()`, same staff-role set.
   * Every attempt is logged, success or refusal, naming the application id
   * and acting staff member only - never the ID value itself.
   */
  async revealGovernmentId(
    user: SessionUser,
    applicationId: string,
  ): Promise<string> {
    if (!UUID_RE.test(applicationId)) throw new NotFoundException();
    let application: ApplicationEntity | null;
    let profile: BorrowerProfileEntity | null;
    try {
      application = await this.applications.findOne({
        where: { id: applicationId },
      });
      profile = application
        ? await this.profiles.findOne({
            where: { userId: application.borrowerId, tenantId: user.tenantId },
          })
        : null;
    } catch (err) {
      this.logger.error(
        'Government ID reveal failed: store unreachable',
        err as Error,
      );
      throw new ServiceUnavailableException('application_service_unavailable');
    }
    if (!application || application.tenantId !== user.tenantId || !profile) {
      try {
        await this.auditLog.record({
          tenantId: user.tenantId,
          action: 'government_id_reveal_refused',
          actorId: user.sub,
          actorEmail: user.email ?? 'unknown',
          actorRole: user.role ?? 'unknown',
          reason: 'not_found',
          detail: { applicationId },
        });
      } catch (err) {
        this.logger.error('Audit log write failed', err as Error);
      }
      throw new NotFoundException();
    }
    try {
      await this.auditLog.record({
        tenantId: user.tenantId,
        action: 'government_id_revealed',
        actorId: user.sub,
        actorEmail: user.email ?? 'unknown',
        actorRole: user.role ?? 'unknown',
        reason: 'wf4_reveal',
        detail: { applicationId },
      });
    } catch (err) {
      this.logger.error('Audit log write failed', err as Error);
    }
    return formatGovernmentId(profile.governmentIdNumber);
  }

  /**
   * Merges the seeded required items with whatever's actually been
   * uploaded - an item with no entry in `documents` is `Missing`. Computed
   * on read, never stored, same principle as `slaHoursLeft()`.
   *
   * Closing-document items (DOC-4) are appended only once they actually
   * exist in `documents` - unlike intake items, they aren't seeded as
   * `Missing` before `acceptOffer()` creates them, since they have no
   * meaning before the offer is accepted.
   */
  private checklistFor(
    stable: boolean,
    documents: DocumentItem[] | null,
  ): DocumentChecklistItem[] {
    const uploaded = documents ?? [];
    const intake: DocumentChecklistItem[] = requiredDocumentItems(stable).map(
      (item) => {
        const found = uploaded.find((d) => d.itemId === item.itemId);
        return {
          itemId: item.itemId,
          label: item.label,
          status: found ? found.status : 'Missing',
          downloadable: found?.storageKey != null,
          remindedAt: found?.remindedAt ?? null,
        };
      },
    );
    const closing: DocumentChecklistItem[] = [];
    for (const item of requiredClosingDocumentItems()) {
      const found = uploaded.find((d) => d.itemId === item.itemId);
      if (found) {
        closing.push({
          itemId: item.itemId,
          label: item.label,
          status: found.status,
          downloadable: found.storageKey != null,
          remindedAt: found.remindedAt,
        });
      }
    }
    return [...intake, ...closing];
  }

  /**
   * An approver decides a recommended (`Approval`-stage) application. Above-
   * authority approvals, segregation-of-duties violations, and missing/
   * invalid decline reason codes are business errors (`{ ok: false }`), not
   * exceptions - the request itself is well-formed, it is just refused, the
   * same pattern `create()` already uses for its own business rules.
   * Supersedes the earlier "approver decides a Review-stage application
   * directly" behavior - see design.md's own named risk/mitigation.
   */
  async decide(
    user: SessionUser,
    applicationId: string,
    dto: DecideApplicationDto,
  ): Promise<DecideApplicationResult> {
    if (!UUID_RE.test(applicationId)) throw new NotFoundException();
    let application: ApplicationEntity | null;
    try {
      application = await this.applications.findOne({
        where: { id: applicationId },
      });
    } catch (err) {
      this.logger.error(
        'Application decision failed: store unreachable',
        err as Error,
      );
      throw new ServiceUnavailableException('application_service_unavailable');
    }
    if (!application || application.tenantId !== user.tenantId) {
      throw new NotFoundException();
    }
    const recommendation = application.recommendation;
    if (application.stage !== 'Approval' || !recommendation) {
      throw new BadRequestException('Application is not awaiting a decision.');
    }
    if (recommendation.by === user.sub) {
      // Best-effort, same as the guard's own permission_denied write: a
      // broken audit write must never change the outcome of the refusal
      // itself (no pass-through, no 500 in its place).
      try {
        await this.auditLog.record({
          tenantId: user.tenantId,
          action: 'self_approval_blocked',
          actorId: user.sub,
          actorEmail: user.email ?? 'unknown',
          actorRole: user.role ?? 'unknown',
          reason: 'segregation_of_duties',
          detail: { applicationId: application.id },
        });
      } catch (err) {
        this.logger.error('Audit log write failed', err as Error);
      }
      return {
        ok: false,
        error:
          'You recommended this case. A different approver must decide it.',
      };
    }

    if (dto.decision === 'approve') {
      const grade = application.decision.grade;
      let authority: { approverAmountLimit: number; approverGrades: string[] };
      try {
        authority = await this.tenantConfig.get(user.tenantId);
      } catch (err) {
        this.logger.error(
          'Application decision failed: store unreachable',
          err as Error,
        );
        throw new ServiceUnavailableException(
          'application_service_unavailable',
        );
      }
      if (
        recommendation.amount > authority.approverAmountLimit ||
        !grade ||
        !authority.approverGrades.includes(grade)
      ) {
        return {
          ok: false,
          error: `This application is above your delegated authority (limit ${formatPeso(authority.approverAmountLimit)}, grades ${authority.approverGrades.join('–')}). Route it to credit committee.`,
        };
      }
      await this.applyDecision(application.id, recommendation.recommendedAt, {
        stage: 'Offer',
        reviewerId: user.sub,
        declineReasonCode: null,
        decidedAt: new Date(),
        stageEnteredAt: new Date(),
      });
      return {
        ok: true,
        stage: 'Offer',
        monthlyPayment: monthlyPayment(
          recommendation.amount,
          recommendation.tenor,
          GRADE_RATE[grade],
        ),
      };
    }

    if (
      !dto.reasonCode ||
      !(DECLINE_REASON_CODES as readonly string[]).includes(dto.reasonCode)
    ) {
      return {
        ok: false,
        error: `Choose a reason: ${DECLINE_REASON_CODES.join(', ')}.`,
      };
    }
    await this.applyDecision(application.id, recommendation.recommendedAt, {
      stage: 'Declined',
      reviewerId: user.sub,
      declineReasonCode: dto.reasonCode,
      decidedAt: new Date(),
      stageEnteredAt: new Date(),
    });
    return { ok: true, stage: 'Declined' };
  }

  /**
   * Tenant-wide team KPIs for the real approvals queue - see
   * `ApprovalsSummary`'s own doc comment for why this is tenant-wide, not
   * per-approver. `decidedToday`/`overridesThisWeek`/the median are all
   * derived from one `decidedAt`-in-the-last-7-days fetch rather than three
   * separate queries.
   */
  async approvalsSummary(user: SessionUser): Promise<ApprovalsSummary> {
    const startOfToday = new Date();
    startOfToday.setHours(0, 0, 0, 0);
    const startOfWeek = new Date(startOfToday);
    startOfWeek.setDate(startOfWeek.getDate() - 6);

    let waitingOnMe: number;
    let decidedThisWeek: ApplicationEntity[];
    try {
      waitingOnMe = await this.applications.count({
        where: { tenantId: user.tenantId, stage: 'Approval' },
      });
      decidedThisWeek = await this.applications.find({
        where: {
          tenantId: user.tenantId,
          decidedAt: Between(startOfWeek, new Date()),
        },
      });
    } catch (err) {
      this.logger.error(
        'Approvals summary failed: store unreachable',
        err as Error,
      );
      throw new ServiceUnavailableException('application_service_unavailable');
    }

    const decidedToday = decidedThisWeek.filter(
      (r) => r.decidedAt! >= startOfToday,
    ).length;
    const overridesThisWeek = decidedThisWeek.filter(
      (r) => r.recommendation?.overrideLevel != null,
    ).length;
    const minutesToDecide = decidedThisWeek
      .filter((r) => r.recommendation)
      .map(
        (r) =>
          (r.decidedAt!.getTime() -
            new Date(r.recommendation!.recommendedAt).getTime()) /
          60000,
      )
      .sort((a, b) => a - b);
    const mid = Math.floor(minutesToDecide.length / 2);
    const medianMinutesToDecide =
      minutesToDecide.length === 0
        ? null
        : minutesToDecide.length % 2 === 1
          ? minutesToDecide[mid]
          : (minutesToDecide[mid - 1] + minutesToDecide[mid]) / 2;

    return {
      waitingOnMe,
      decidedToday,
      overridesThisWeek,
      medianMinutesToDecide,
    };
  }

  /**
   * WF-11's "Segregation of duties screen" - blocked attempts come from the
   * audit log (`self_approval_blocked`, written by `decide()`); clean pairs
   * are derived read-only from already-persisted application fields, never
   * their own audit-log write (every decided application already records
   * who recommended it and who decided it). Tenant-wide, newest first.
   */
  async segregationOfDuties(
    tenantId: string,
  ): Promise<SegregationOfDutiesView> {
    let decidedApplications: ApplicationEntity[];
    try {
      decidedApplications = await this.applications.find({
        where: {
          tenantId,
          decidedAt: Not(IsNull()),
          reviewerId: Not(IsNull()),
        },
        order: { decidedAt: 'DESC' },
      });
    } catch (err) {
      this.logger.error(
        'Segregation of duties read failed: store unreachable',
        err as Error,
      );
      throw new ServiceUnavailableException('application_service_unavailable');
    }

    const auditEntries = await this.auditLog.list(tenantId);
    const blockedAttempts: BlockedSelfApproval[] = auditEntries
      .filter((e) => e.action === 'self_approval_blocked')
      .map((e) => ({
        applicationId: (e.detail['applicationId'] as string) ?? '',
        actorId: e.actorId,
        actorEmail: e.actorEmail,
        at: e.createdAt,
      }));

    const cleanPairs: CleanMakerCheckerPair[] = decidedApplications
      .filter((a) => a.recommendation && a.recommendation.by !== a.reviewerId)
      .map((a) => ({
        applicationId: a.id,
        recommendedBy: a.recommendation!.by,
        decidedBy: a.reviewerId!,
        outcome: a.stage === 'Declined' ? 'Declined' : 'Offer',
        decidedAt: a.decidedAt!.toISOString(),
      }));

    return { blockedAttempts, cleanPairs };
  }

  /**
   * BKG-4's exceptions queue: every `Booking`-stage application currently
   * carrying a recorded core-banking failure (reverted there by
   * `checkBooking()`). Resolved applications (since re-checked and
   * disbursed, or never failed) never appear here - reading `lastFailureReason`
   * straight off the stored `booking` state, nothing separately tracked.
   */
  async bookingExceptions(tenantId: string): Promise<BookingExceptionItem[]> {
    let rows: ApplicationEntity[];
    try {
      rows = await this.applications.find({
        where: { tenantId, stage: 'Booking' },
      });
    } catch (err) {
      this.logger.error(
        'Booking exceptions read failed: store unreachable',
        err as Error,
      );
      throw new ServiceUnavailableException('application_service_unavailable');
    }
    return rows
      .filter((a) => a.booking?.lastFailureReason)
      .map((a) => ({
        applicationId: a.id,
        productCode: a.productCode,
        amount: a.amount,
        tenor: a.tenor,
        idempotencyKey: a.booking!.idempotencyKey,
        failureReason: a.booking!.lastFailureReason!,
        attempts: a.booking!.attempts ?? 0,
      }));
  }

  /**
   * BKG-4's reconciliation view - every count computed live from stored
   * state, never cached or hardcoded. "Duplicates detected" is delegated to
   * `CoreBankingService`, which owns the account records that count asserts
   * an invariant over.
   */
  async bookingReconciliation(
    tenantId: string,
  ): Promise<BookingReconciliationView> {
    let bookingsSent: number;
    let accountsConfirmed: number;
    let openExceptions: number;
    try {
      bookingsSent = await this.applications
        .createQueryBuilder('a')
        .where('a.tenant_id = :tenantId', { tenantId })
        .andWhere('a.booking IS NOT NULL')
        .getCount();
      accountsConfirmed = await this.applications.count({
        where: { tenantId, stage: 'Disbursed' },
      });
      openExceptions = await this.applications
        .createQueryBuilder('a')
        .where('a.tenant_id = :tenantId', { tenantId })
        .andWhere("a.stage = 'Booking'")
        .andWhere("a.booking->>'lastFailureReason' IS NOT NULL")
        .getCount();
    } catch (err) {
      this.logger.error(
        'Booking reconciliation read failed: store unreachable',
        err as Error,
      );
      throw new ServiceUnavailableException('application_service_unavailable');
    }
    const duplicatesDetected = await this.coreBanking.duplicateCount(tenantId);
    return {
      bookingsSent,
      accountsConfirmed,
      openExceptions,
      duplicatesDetected,
    };
  }

  /**
   * CMP-2's "every consent in one place" - tenant-wide, compliance-only,
   * newest-first. Stitched in-memory from already-persisted rows (same
   * style as `segregationOfDuties()` above), not a query-builder join: no
   * raw SQL, and simple to test. Showing the borrower's own email here is
   * deliberate - this is a compliance identity-lookup screen, not an
   * audit-log detail blob (see design.md of `real-consent-records-screen`
   * for why that distinction holds and INT-2/PR#27's audit-log-PII lesson
   * does not apply here).
   */
  async consentRecords(
    tenantId: string,
    filters: {
      kind?: ConsentKind;
      channel?: ConsentChannel;
      search?: string;
    } = {},
  ): Promise<ConsentRecordView[]> {
    let applications: ApplicationEntity[];
    try {
      applications = await this.applications.find({ where: { tenantId } });
    } catch (err) {
      this.logger.error(
        'Consent records read failed: store unreachable',
        err as Error,
      );
      throw new ServiceUnavailableException('application_service_unavailable');
    }

    const applicationById = new Map(applications.map((a) => [a.id, a]));
    if (applicationById.size === 0) return [];

    const consentWhere: Record<string, unknown> = {
      applicationId: In([...applicationById.keys()]),
    };
    if (filters.kind) consentWhere['kind'] = filters.kind;
    if (filters.channel) consentWhere['channel'] = filters.channel;

    const consents = await this.consents.find({
      where: consentWhere,
      order: { capturedAt: 'DESC' },
    });

    const borrowerIds = [...new Set(applications.map((a) => a.borrowerId))];
    const borrowers =
      borrowerIds.length > 0
        ? await this.users.find({ where: { id: In(borrowerIds) } })
        : [];
    const borrowerById = new Map(borrowers.map((u) => [u.id, u]));

    let rows: ConsentRecordView[] = consents.map((c) => {
      const application = applicationById.get(c.applicationId)!;
      const borrower = borrowerById.get(application.borrowerId);
      return {
        id: c.id,
        kind: c.kind,
        termsVersion: c.termsVersion,
        capturedAt: c.capturedAt.toISOString(),
        channel: c.channel,
        applicationId: application.id,
        productCode: application.productCode,
        borrowerId: application.borrowerId,
        borrowerEmail: borrower?.email ?? '',
      };
    });

    if (filters.search) {
      const needle = filters.search.toLowerCase();
      rows = rows.filter(
        (r) =>
          r.borrowerEmail.toLowerCase().includes(needle) ||
          r.applicationId === filters.search,
      );
    }

    return rows;
  }

  /**
   * Recomputes exactly what `decide()` itself computes on approval, writing
   * nothing - see design.md of `real-approvals-queue`. Shares `decide()`'s
   * own preconditions (stage `Approval`, non-null recommendation) and its
   * segregation-of-duties check, so this can never preview a figure for a
   * case `decide()` would then refuse to approve. Does not share the
   * delegated-authority check: that's a refusal reason for approving, not
   * for previewing what approving would produce.
   */
  async previewApproval(
    user: SessionUser,
    applicationId: string,
  ): Promise<ApprovePreviewResult> {
    if (!UUID_RE.test(applicationId)) throw new NotFoundException();
    let application: ApplicationEntity | null;
    try {
      application = await this.applications.findOne({
        where: { id: applicationId },
      });
    } catch (err) {
      this.logger.error(
        'Approval preview failed: store unreachable',
        err as Error,
      );
      throw new ServiceUnavailableException('application_service_unavailable');
    }
    if (!application || application.tenantId !== user.tenantId) {
      throw new NotFoundException();
    }
    const recommendation = application.recommendation;
    if (application.stage !== 'Approval' || !recommendation) {
      throw new BadRequestException('Application is not awaiting a decision.');
    }
    if (recommendation.by === user.sub) {
      return {
        ok: false,
        error:
          'You recommended this case. A different approver must decide it.',
      };
    }
    const grade = application.decision.grade;
    if (!grade) {
      throw new BadRequestException('Application is not awaiting a decision.');
    }
    return {
      ok: true,
      monthlyPayment: monthlyPayment(
        recommendation.amount,
        recommendation.tenor,
        GRADE_RATE[grade],
      ),
    };
  }

  /**
   * An officer uploads a document for one of the application's own
   * checklist items. The real file bytes are stored
   * (`DocumentStorageService`) - see design.md of
   * `real-document-generation-and-storage`. Validates type/size against
   * the real uploaded file before running the simulated scan and marking
   * the item Received.
   */
  async uploadDocument(
    user: SessionUser,
    applicationId: string,
    dto: {
      itemId: string;
      fileName: string;
      sizeBytes: number;
      mimeType: string;
      buffer: Buffer;
    },
  ): Promise<UploadDocumentResult> {
    if (!UUID_RE.test(applicationId)) throw new NotFoundException();
    let application: ApplicationEntity | null;
    let profile: BorrowerProfileEntity | null;
    try {
      application = await this.applications.findOne({
        where: { id: applicationId },
      });
      profile = application
        ? await this.profiles.findOne({
            where: {
              userId: application.borrowerId,
              tenantId: user.tenantId,
            },
          })
        : null;
    } catch (err) {
      this.logger.error(
        'Document upload failed: store unreachable',
        err as Error,
      );
      throw new ServiceUnavailableException('application_service_unavailable');
    }
    if (!application || application.tenantId !== user.tenantId) {
      throw new NotFoundException();
    }
    if (!OPEN_STAGES.includes(application.stage)) {
      throw new BadRequestException(
        'This application is closed; its documents can no longer change.',
      );
    }
    const required = requiredDocumentItems(profile?.stable ?? true);
    const item = required.find((i) => i.itemId === dto.itemId);
    if (!item) {
      throw new BadRequestException(
        'This item is not on the application’s own checklist.',
      );
    }
    if (
      !(ACCEPTED_DOCUMENT_TYPES as readonly string[]).includes(dto.mimeType)
    ) {
      return {
        ok: false,
        error: 'Upload a PDF, JPG, or PNG file.',
      };
    }
    const limitBytes = DOCUMENT_SIZE_LIMIT_MB * 1024 * 1024;
    if (dto.sizeBytes > limitBytes) {
      return {
        ok: false,
        error: `This file is ${(dto.sizeBytes / (1024 * 1024)).toFixed(1)} MB. The limit is ${DOCUMENT_SIZE_LIMIT_MB} MB.`,
      };
    }
    // Simulated virus scan - every external check in this pipeline (bureau,
    // eKYC, AML) is a simulated provider behind the same kind of call;
    // this one always resolves clean, synchronously, since no real scanner
    // is wired up yet (see design.md).
    const storageKey = await this.documentStorage.save(dto.buffer);
    const uploaded: DocumentItem = {
      itemId: item.itemId,
      label: item.label,
      status: 'Received',
      fileName: dto.fileName,
      sizeBytes: dto.sizeBytes,
      mimeType: dto.mimeType,
      uploadedAt: new Date().toISOString(),
      verifiedAt: null,
      storageKey,
      remindedAt: null,
    };
    const superseded = (application.documents ?? []).find(
      (d) => d.itemId === item.itemId,
    );
    const existing = (application.documents ?? []).filter(
      (d) => d.itemId !== item.itemId,
    );
    const documents = [...existing, uploaded];
    const written = await this.writeDocuments(
      applicationId,
      application.documents,
      documents,
    );
    if (!written) {
      // The new file was already saved, but no checklist item now points to
      // it - remove it rather than leaking it, same as a superseded
      // re-upload below.
      await this.documentStorage.delete(storageKey);
      return {
        ok: false,
        error:
          'This application’s documents changed in the meantime. Reload and try again.',
      };
    }
    // Only delete the superseded file once its replacement is durably
    // referenced - never before the write that stops pointing at it.
    if (superseded?.storageKey) {
      await this.documentStorage.delete(superseded.storageKey);
    }
    return {
      ok: true,
      checklist: this.checklistFor(profile?.stable ?? true, documents),
    };
  }

  /**
   * Guards against two concurrent writers computing conflicting replacement
   * arrays from the same stale read (e.g. one officer uploading one item
   * while another uploads a different item moments later) - pins the write
   * to the exact `documents` value just read, the same optimistic-
   * concurrency principle `decide()`'s own `recommendation ->> 'recommendedAt'`
   * pin already uses for a different column. `false` means another request
   * already changed the documents array first; the caller is asked to
   * reload and retry rather than silently losing the earlier write.
   */
  private async writeDocuments(
    applicationId: string,
    prevDocuments: DocumentItem[] | null,
    next: DocumentItem[],
  ): Promise<boolean> {
    const qb = this.applications
      .createQueryBuilder()
      .update(ApplicationEntity)
      .set({ documents: next })
      .where('id = :id', { id: applicationId });
    if (prevDocuments === null) {
      qb.andWhere('documents IS NULL');
    } else {
      qb.andWhere('documents = CAST(:prev AS jsonb)', {
        prev: JSON.stringify(prevDocuments),
      });
    }
    const result = await qb.execute();
    return result.affected === 1;
  }

  /**
   * An officer moves a Received checklist item to Verified. Refused for
   * any other current status (Missing or already Verified).
   */
  async verifyDocument(
    user: SessionUser,
    applicationId: string,
    itemId: string,
  ): Promise<VerifyDocumentResult> {
    if (!UUID_RE.test(applicationId)) throw new NotFoundException();
    let application: ApplicationEntity | null;
    let profile: BorrowerProfileEntity | null;
    try {
      application = await this.applications.findOne({
        where: { id: applicationId },
      });
      profile = application
        ? await this.profiles.findOne({
            where: {
              userId: application.borrowerId,
              tenantId: user.tenantId,
            },
          })
        : null;
    } catch (err) {
      this.logger.error(
        'Document verify failed: store unreachable',
        err as Error,
      );
      throw new ServiceUnavailableException('application_service_unavailable');
    }
    if (!application || application.tenantId !== user.tenantId) {
      throw new NotFoundException();
    }
    const documents = application.documents ?? [];
    const target = documents.find((d) => d.itemId === itemId);
    if (!target || target.status !== 'Received') {
      return {
        ok: false,
        error: 'Only a received document can be verified.',
      };
    }
    const updated = documents.map((d) =>
      d.itemId === itemId
        ? {
            ...d,
            status: 'Verified' as const,
            verifiedAt: new Date().toISOString(),
          }
        : d,
    );
    const written = await this.writeDocuments(
      applicationId,
      documents,
      updated,
    );
    if (!written) {
      return {
        ok: false,
        error:
          'This application’s documents changed in the meantime. Reload and try again.',
      };
    }
    return {
      ok: true,
      checklist: this.checklistFor(profile?.stable ?? true, updated),
    };
  }

  /**
   * Streams a checklist item's real stored file back to an authorized
   * viewer: a staff member in the application's own tenant, or the
   * borrower who owns it - the one route in this file genuinely shared
   * between both audiences (officers download intake docs, borrowers
   * download their own closing docs). `itemId === BANK_STATEMENT_ITEM_ID`
   * is a special case reading the separate `bankStatementStorageKey`
   * column, not the `documents` checklist array. See design.md of
   * `real-document-generation-and-storage`.
   */
  async downloadDocument(
    user: SessionUser,
    applicationId: string,
    itemId: string,
  ): Promise<{ buffer: Buffer; fileName: string; mimeType: string }> {
    if (!UUID_RE.test(applicationId)) throw new NotFoundException();
    let application: ApplicationEntity | null;
    try {
      application = await this.applications.findOne({
        where: { id: applicationId },
      });
    } catch (err) {
      this.logger.error(
        'Document download failed: store unreachable',
        err as Error,
      );
      throw new ServiceUnavailableException('application_service_unavailable');
    }
    if (!application || application.tenantId !== user.tenantId) {
      throw new NotFoundException();
    }
    const isOwner = application.borrowerId === user.sub;
    const isStaff = user.role !== undefined && user.role !== 'borrower';
    if (!isOwner && !isStaff) throw new NotFoundException();

    if (itemId === BANK_STATEMENT_ITEM_ID) {
      if (!application.bankStatementStorageKey) throw new NotFoundException();
      const buffer = await this.documentStorage.read(
        application.bankStatementStorageKey,
      );
      return {
        buffer,
        fileName: 'bank-statement.pdf',
        mimeType: 'application/pdf',
      };
    }

    const item = (application.documents ?? []).find((d) => d.itemId === itemId);
    if (!item || !item.storageKey) throw new NotFoundException();
    const buffer = await this.documentStorage.read(item.storageKey);
    return { buffer, fileName: item.fileName, mimeType: item.mimeType };
  }

  /**
   * An officer uploads a bank statement against the active `ri1` info
   * request and receives a simulated income/obligation analysis (DEC-3).
   * Distinct from `uploadDocument()`: that method is keyed to the fixed
   * per-product checklist (`requiredDocumentItems()`); this is keyed to
   * `infoRequestItems`, the ad-hoc borrower-response request `requestInfo()`
   * already writes. Never touches `decision` - the analysis lives in its
   * own `bankStatementAnalysis` field, new evidence shown alongside the
   * original (immutable) decision, not a retroactive edit of it. See
   * design.md of `bank-statement-analysis`.
   */
  async analyzeBankStatement(
    user: SessionUser,
    applicationId: string,
    dto: {
      fileName: string;
      sizeBytes: number;
      mimeType: string;
      buffer: Buffer;
    },
  ): Promise<AnalyzeBankStatementResult> {
    if (!UUID_RE.test(applicationId)) throw new NotFoundException();
    let application: ApplicationEntity | null;
    try {
      application = await this.applications.findOne({
        where: { id: applicationId },
      });
    } catch (err) {
      this.logger.error(
        'Bank statement analysis failed: store unreachable',
        err as Error,
      );
      throw new ServiceUnavailableException('application_service_unavailable');
    }
    if (!application || application.tenantId !== user.tenantId) {
      throw new NotFoundException();
    }
    if (
      application.stage !== 'Info requested' ||
      !(application.infoRequestItems ?? []).includes(BANK_STATEMENT_ITEM_ID)
    ) {
      throw new BadRequestException(
        'No bank statement is currently requested on this application.',
      );
    }
    if (
      !(ACCEPTED_DOCUMENT_TYPES as readonly string[]).includes(dto.mimeType)
    ) {
      return {
        ok: false,
        error: 'Upload a PDF, JPG, or PNG file.',
      };
    }
    const limitBytes = DOCUMENT_SIZE_LIMIT_MB * 1024 * 1024;
    if (dto.sizeBytes > limitBytes) {
      return {
        ok: false,
        error: `This file is ${(dto.sizeBytes / (1024 * 1024)).toFixed(1)} MB. The limit is ${DOCUMENT_SIZE_LIMIT_MB} MB.`,
      };
    }
    // Simulated virus scan - same stand-in as uploadDocument()'s; always
    // resolves clean, synchronously, since no real scanner is wired up yet.
    const analysis = simulateBankStatementAnalysis(
      application.income,
      application.obligations,
      application.amount,
    );
    const storageKey = await this.documentStorage.save(dto.buffer);
    const written = await this.writeBankStatementAnalysis(
      applicationId,
      application.bankStatementAnalysis,
      analysis,
      storageKey,
    );
    if (!written) {
      return {
        ok: false,
        error:
          'This application’s analysis changed in the meantime. Reload and try again.',
      };
    }
    return { ok: true, analysis };
  }

  /** Same optimistic-concurrency principle as `writeDocuments()`, pinned to `bank_statement_analysis` instead. */
  private async writeBankStatementAnalysis(
    applicationId: string,
    prev: BankStatementAnalysis | null,
    next: BankStatementAnalysis,
    storageKey: string,
  ): Promise<boolean> {
    const qb = this.applications
      .createQueryBuilder()
      .update(ApplicationEntity)
      .set({ bankStatementAnalysis: next, bankStatementStorageKey: storageKey })
      .where('id = :id', { id: applicationId });
    if (prev === null) {
      qb.andWhere('bank_statement_analysis IS NULL');
    } else {
      qb.andWhere('bank_statement_analysis = CAST(:prev AS jsonb)', {
        prev: JSON.stringify(prev),
      });
    }
    const result = await qb.execute();
    return result.affected === 1;
  }

  /**
   * The Truth-in-Lending disclosure for the borrower's own `Offer`-stage
   * application, computed by `disclosure()` from `@aim-ready/core` - never
   * re-derived independently here. Reads `recommendation.amount`/`.tenor`,
   * not `application.amount`/`.tenor`: `decide()`'s approve path never
   * updates the application's own fields, only the frozen `recommendation`
   * (which survives into `Offer` - only `returnToOfficer()` clears it), so
   * a counter-offer's approved terms only ever live on `recommendation`.
   */
  async disclosureForBorrower(
    user: SessionUser,
    applicationId: string,
  ): Promise<Disclosure> {
    if (!UUID_RE.test(applicationId)) throw new NotFoundException();
    let application: ApplicationEntity | null;
    try {
      application = await this.applications.findOne({
        where: { id: applicationId },
      });
    } catch (err) {
      this.logger.error(
        'Disclosure lookup failed: store unreachable',
        err as Error,
      );
      throw new ServiceUnavailableException('application_service_unavailable');
    }
    if (
      !application ||
      application.tenantId !== user.tenantId ||
      application.borrowerId !== user.sub
    ) {
      throw new NotFoundException();
    }
    if (application.stage !== 'Offer') {
      throw new BadRequestException('Application has no approved terms yet.');
    }
    const grade = application.decision.grade;
    if (!grade) {
      throw new BadRequestException('Application has no approved terms yet.');
    }
    // A straight-through auto-approve (DEC-1) never goes through an
    // officer's `recommend()` - `application.recommendation` is `null` and
    // the applicant's own originally-requested amount/tenor ARE the
    // approved terms (nothing adjusted them). Same fallback `acceptOffer()`
    // uses; an auto-approved application reaches `Offer` this way in
    // practice, so this isn't a theoretical case.
    const amount = application.recommendation?.amount ?? application.amount;
    const tenor = application.recommendation?.tenor ?? application.tenor;
    return disclosure({
      principal: amount,
      months: tenor,
      monthlyAddOnRatePct: GRADE_RATE[grade],
      feeRate:
        PRODUCTS[application.productCode as keyof typeof PRODUCTS].feeRate,
    });
  }

  /**
   * SS-3 (real loan view, read live from core). The loan account, its
   * schedule, and its transaction history are genuinely core-banking data,
   * read via `CoreBankingService` unchanged. `netProceeds`/`effectiveRatePct`
   * are NOT core-banking data - `LoanAccountEntity` stores no product/fee
   * rate, so they're computed the same way `disclosureForBorrower()`
   * computes them for the `Offer` stage: the shared `disclosure()`
   * calculation applied to the loan account's own frozen
   * `principal`/`tenor`/`grade` plus the application's own stored
   * `productCode` (for `feeRate`). See real-loan-view's design.md.
   */
  async loanForBorrower(
    user: SessionUser,
    applicationId: string,
  ): Promise<LoanView> {
    if (!UUID_RE.test(applicationId)) throw new NotFoundException();
    let application: ApplicationEntity | null;
    try {
      application = await this.applications.findOne({
        where: { id: applicationId },
      });
    } catch (err) {
      this.logger.error(
        'Loan view lookup failed: store unreachable',
        err as Error,
      );
      throw new ServiceUnavailableException('application_service_unavailable');
    }
    if (
      !application ||
      application.tenantId !== user.tenantId ||
      application.borrowerId !== user.sub
    ) {
      throw new NotFoundException();
    }
    if (application.stage !== 'Disbursed') {
      throw new BadRequestException('This application has no booked loan yet.');
    }
    const [account, schedule, transactions] = await Promise.all([
      this.coreBanking.getAccount(user.tenantId, applicationId),
      this.coreBanking.getSchedule(user.tenantId, applicationId),
      this.coreBanking.getTransactions(user.tenantId, applicationId),
    ]);
    const { netProceeds, effectiveRatePct } = disclosure({
      principal: account.principal,
      months: account.tenor,
      monthlyAddOnRatePct: GRADE_RATE[account.grade],
      feeRate:
        PRODUCTS[application.productCode as keyof typeof PRODUCTS].feeRate,
    });
    return { account, schedule, transactions, netProceeds, effectiveRatePct };
  }

  /**
   * A borrower accepts their own `Offer`-stage application's terms,
   * acknowledging the disclosure statement - ported from the simulated
   * console's own `acceptOffer(acknowledged)` (`apps/web/src/mock/actions.ts`),
   * same refusal message. Generates the full closing-document checklist in
   * one atomic step: the disclosure statement immediately `Acknowledged`,
   * the loan agreement and promissory note `Sent for signature` - the
   * simulated flow spreads this across two steps (an `advanceBank()` timer
   * tick generates the agreement/note later) because it simulates a
   * background bank process; the real pipeline has no such process to
   * simulate a delay against, so there is nothing to wait on (see
   * design.md's own note on this deliberate collapse).
   *
   * Race-safe the same way `applyDecision()` is: the write is a conditional
   * `UPDATE ... WHERE stage = 'Offer' AND documents = :prev`, not a
   * `findOne` + `save()`. The `documents` pin (not just `stage`) matters
   * here specifically because `Offer` is still an `OPEN_STAGES` member - an
   * officer verifying an unrelated intake document
   * (`uploadDocument()`/`verifyDocument()`) could otherwise race this same
   * write to the same jsonb column.
   */
  async acceptOffer(
    user: SessionUser,
    applicationId: string,
    dto: AcceptOfferDto,
  ): Promise<AcceptOfferResult> {
    if (!UUID_RE.test(applicationId)) throw new NotFoundException();
    let application: ApplicationEntity | null;
    let profile: BorrowerProfileEntity | null;
    let borrower: UserEntity | null;
    try {
      application = await this.applications.findOne({
        where: { id: applicationId },
      });
      profile = application
        ? await this.profiles.findOne({
            where: { userId: application.borrowerId, tenantId: user.tenantId },
          })
        : null;
      borrower = application
        ? await this.users.findOne({
            where: { id: application.borrowerId, tenantId: user.tenantId },
          })
        : null;
    } catch (err) {
      this.logger.error(
        'Offer acceptance failed: store unreachable',
        err as Error,
      );
      throw new ServiceUnavailableException('application_service_unavailable');
    }
    // Same "not found" for a missing application and one that isn't the
    // caller's own as `close()`/`disclosureForBorrower()` - prevents a
    // borrower enumerating valid ids within their tenant.
    if (
      !application ||
      !borrower ||
      application.tenantId !== user.tenantId ||
      application.borrowerId !== user.sub
    ) {
      throw new NotFoundException();
    }
    if (!dto.acknowledged) {
      return {
        ok: false,
        error: 'Acknowledge the disclosure statement first.',
      };
    }
    if (application.stage !== 'Offer') {
      return { ok: false, error: 'No offer right now.' };
    }
    // A straight-through auto-approve (DEC-1) never goes through an
    // officer's `recommend()` - `application.recommendation` is `null` and
    // the applicant's own originally-requested amount/tenor ARE the
    // approved terms (nothing adjusted them). Only a counter-offer or an
    // approver-approved recommendation carries its own, possibly
    // different, amount/tenor - same fallback `disclosureForBorrower()`
    // uses for the same reason.
    const amount = application.recommendation?.amount ?? application.amount;
    const tenor = application.recommendation?.tenor ?? application.tenor;
    const grade = application.decision.grade;
    if (!grade) {
      return { ok: false, error: 'No offer right now.' };
    }
    const disclosureFigures = disclosure({
      principal: amount,
      months: tenor,
      monthlyAddOnRatePct: GRADE_RATE[grade],
      feeRate:
        PRODUCTS[application.productCode as keyof typeof PRODUCTS].feeRate,
    });
    const closingDocInput: ClosingDocumentInput = {
      borrowerName: borrower.name,
      productCode: application.productCode,
      amount,
      tenor,
      disclosure: disclosureFigures,
    };
    const generated = await this.documentTemplates.generate(closingDocInput);
    const [
      disclosureStatementKey,
      loanAgreementPlaceholder,
      promissoryNotePlaceholder,
    ] = await Promise.all([
      this.documentStorage.save(generated.disclosureStatement),
      this.documentSigning.addPlaceholder(generated.loanAgreementDoc),
      this.documentSigning.addPlaceholder(generated.promissoryNoteDoc),
    ]);
    const loanAgreementKey = await this.documentStorage.save(
      loanAgreementPlaceholder,
    );
    const promissoryNoteKey = await this.documentStorage.save(
      promissoryNotePlaceholder,
    );
    const generatedFiles: Record<
      string,
      { buffer: Buffer; storageKey: string }
    > = {
      'disclosure-statement': {
        buffer: generated.disclosureStatement,
        storageKey: disclosureStatementKey,
      },
      'loan-agreement': {
        buffer: loanAgreementPlaceholder,
        storageKey: loanAgreementKey,
      },
      'promissory-note': {
        buffer: promissoryNotePlaceholder,
        storageKey: promissoryNoteKey,
      },
    };
    const now = new Date().toISOString();
    const closingDocuments: DocumentItem[] = requiredClosingDocumentItems().map(
      (item) => {
        const file = generatedFiles[item.itemId];
        return {
          itemId: item.itemId,
          label: item.label,
          status:
            item.itemId === 'disclosure-statement'
              ? 'Acknowledged'
              : 'Sent for signature',
          fileName: `${item.label}.pdf`,
          sizeBytes: file?.buffer.byteLength ?? 0,
          mimeType: 'application/pdf',
          uploadedAt: now,
          verifiedAt: null,
          storageKey: file?.storageKey ?? null,
          remindedAt: null,
        };
      },
    );
    const existing = (application.documents ?? []).filter(
      (d) => !closingDocuments.some((c) => c.itemId === d.itemId),
    );
    const documents = [...existing, ...closingDocuments];
    const written = await this.writeDocumentsAndStage(
      applicationId,
      'Offer',
      application.documents,
      documents,
      'Documentation',
    );
    if (!written) {
      return {
        ok: false,
        error: 'No offer right now.',
      };
    }
    return {
      ok: true,
      checklist: this.checklistFor(profile?.stable ?? true, documents),
    };
  }

  /**
   * A borrower e-signs every currently pending closing document in one
   * call - ported from the simulated console's own `signDocuments(typedName,
   * agree)`, same validation messages, same "sign every `Sent for
   * signature` item at once" behavior (not a per-item endpoint). Applies a
   * real cryptographic signature (`DocumentSigningService`) to each
   * pending item's already-stored, placeholder-bearing PDF
   * (`acceptOffer()` prepared the placeholder at generation time), storing
   * the signed bytes under a new storage key - the unsigned original is
   * left in place, untouched, as a "what was presented" vs. "what was
   * signed" trail. See design.md of `real-document-generation-and-storage`.
   *
   * Once every closing item is signed/acknowledged, this same write also
   * advances `Documentation` -> `Booking` - a single atomic operation, not
   * a separate follow-up write. `Booking` is terminal for this slice.
   */
  async signClosingDocuments(
    user: SessionUser,
    applicationId: string,
    dto: SignDocumentsDto,
  ): Promise<SignClosingDocumentsResult> {
    if (!UUID_RE.test(applicationId)) throw new NotFoundException();
    let application: ApplicationEntity | null;
    let borrower: UserEntity | null;
    let profile: BorrowerProfileEntity | null;
    try {
      application = await this.applications.findOne({
        where: { id: applicationId },
      });
      borrower = application
        ? await this.users.findOne({
            where: { id: application.borrowerId, tenantId: user.tenantId },
          })
        : null;
      profile = application
        ? await this.profiles.findOne({
            where: { userId: application.borrowerId, tenantId: user.tenantId },
          })
        : null;
    } catch (err) {
      this.logger.error(
        'Document signing failed: store unreachable',
        err as Error,
      );
      throw new ServiceUnavailableException('application_service_unavailable');
    }
    if (
      !application ||
      !borrower ||
      application.tenantId !== user.tenantId ||
      application.borrowerId !== user.sub
    ) {
      throw new NotFoundException();
    }
    const pending = (application.documents ?? []).filter(
      (d) =>
        CLOSING_SIGNATURE_ITEM_IDS.includes(d.itemId) &&
        d.status === 'Sent for signature',
    );
    if (application.stage !== 'Documentation' || pending.length === 0) {
      return { ok: false, error: 'Nothing to sign.' };
    }
    if (dto.typedName.trim().toLowerCase() !== borrower.name.toLowerCase()) {
      return {
        ok: false,
        error: `Type your name exactly as it appears on your account: ${borrower.name}.`,
      };
    }
    if (!dto.agree) {
      return {
        ok: false,
        error: 'Tick the box to agree to sign electronically.',
      };
    }
    const now = new Date().toISOString();
    const signed = new Map<string, { storageKey: string; sizeBytes: number }>();
    for (const item of pending) {
      if (!item.storageKey) continue;
      const unsignedBytes = await this.documentStorage.read(item.storageKey);
      const signedBytes = await this.documentSigning.sign(
        unsignedBytes,
        borrower.name,
      );
      const storageKey = await this.documentStorage.save(signedBytes);
      signed.set(item.itemId, {
        storageKey,
        sizeBytes: signedBytes.byteLength,
      });
    }
    const documents = (application.documents ?? []).map((d) => {
      if (!pending.some((p) => p.itemId === d.itemId)) return d;
      const s = signed.get(d.itemId);
      // A pending item with no `storageKey` never gets a real signed file
      // (the loop above skips it) - never mark it 'Signed' without one.
      // Not reachable through this service's own code paths today; only a
      // defensive guard against stale/legacy data.
      if (!s) return d;
      return {
        ...d,
        status: 'Signed' as const,
        verifiedAt: now,
        storageKey: s.storageKey,
        sizeBytes: s.sizeBytes,
      };
    });
    const written = await this.writeDocumentsAndStage(
      applicationId,
      'Documentation',
      application.documents,
      documents,
      'Booking',
    );
    if (!written) {
      return {
        ok: false,
        error:
          'This application’s documents changed in the meantime. Reload and try again.',
      };
    }
    return {
      ok: true,
      stage: 'Booking',
      checklist: this.checklistFor(profile?.stable ?? true, documents),
    };
  }

  /**
   * DOC-4's real "Documents and signing" status screen (loan operations):
   * every Documentation-stage case's closing-document checklist, tenant-
   * wide. Closing documents now generate automatically at `acceptOffer()`
   * (PR #48) - this view exists so staff can see where each one actually
   * stands and follow up if a borrower hasn't signed yet, not to trigger
   * generation (there's nothing left to generate by the time a case is
   * here).
   */
  async signingQueue(tenantId: string): Promise<SigningQueueItem[]> {
    let applications: ApplicationEntity[];
    try {
      applications = await this.applications.find({
        where: { tenantId, stage: 'Documentation' },
        order: { stageEnteredAt: 'DESC' },
      });
    } catch (err) {
      this.logger.error(
        'Signing queue read failed: store unreachable',
        err as Error,
      );
      throw new ServiceUnavailableException('application_service_unavailable');
    }
    if (applications.length === 0) return [];

    const borrowerIds = [...new Set(applications.map((a) => a.borrowerId))];
    const borrowers = await this.users.find({
      where: { id: In(borrowerIds) },
    });
    const borrowerById = new Map(borrowers.map((u) => [u.id, u]));

    return applications
      .map((a) => {
        const uploaded = a.documents ?? [];
        // Only documents genuinely awaiting a signature - the disclosure
        // statement is always `Acknowledged` immediately at acceptOffer(),
        // never `Sent for signature`, so it never belongs on this screen.
        const documents: DocumentChecklistItem[] =
          requiredClosingDocumentItems()
            .map((item) => uploaded.find((d) => d.itemId === item.itemId))
            .filter(
              (d): d is DocumentItem =>
                d != null && d.status === 'Sent for signature',
            )
            .map((d) => ({
              itemId: d.itemId,
              label: d.label,
              status: d.status,
              downloadable: d.storageKey != null,
              remindedAt: d.remindedAt,
            }));
        return {
          id: a.id,
          borrowerName: borrowerById.get(a.borrowerId)?.name ?? 'Unknown',
          productCode: a.productCode,
          amount: a.amount,
          tenor: a.tenor,
          documents,
        };
      })
      .filter((row) => row.documents.length > 0);
  }

  /**
   * Logs that loan operations followed up with the borrower about an
   * unsigned closing document - there's no real e-signature provider
   * behind this build to resend a notification through (see design.md of
   * `real-signing-status-screen`), so this records a real, persisted,
   * audit-visible timestamp rather than pretending to trigger an email
   * that nothing would actually send. Refused for an item that isn't
   * genuinely awaiting a signature.
   */
  async resendSignatureRequest(
    user: SessionUser,
    applicationId: string,
    itemId: string,
  ): Promise<ResendSignatureRequestResult> {
    if (!UUID_RE.test(applicationId)) throw new NotFoundException();
    let application: ApplicationEntity | null;
    try {
      application = await this.applications.findOne({
        where: { id: applicationId },
      });
    } catch (err) {
      this.logger.error(
        'Signature-request resend failed: store unreachable',
        err as Error,
      );
      throw new ServiceUnavailableException('application_service_unavailable');
    }
    if (!application || application.tenantId !== user.tenantId) {
      throw new NotFoundException();
    }
    const documents = application.documents ?? [];
    const item = documents.find((d) => d.itemId === itemId);
    if (
      !item ||
      !CLOSING_SIGNATURE_ITEM_IDS.includes(itemId) ||
      item.status !== 'Sent for signature'
    ) {
      return { ok: false, error: 'Nothing to resend for this item.' };
    }
    const remindedAt = new Date().toISOString();
    const next = documents.map((d) =>
      d.itemId === itemId ? { ...d, remindedAt } : d,
    );
    const written = await this.writeDocuments(
      applicationId,
      application.documents,
      next,
    );
    if (!written) {
      return {
        ok: false,
        error:
          'This application’s documents changed in the meantime. Reload and try again.',
      };
    }
    try {
      await this.auditLog.record({
        tenantId: user.tenantId,
        action: 'signature_request_resent',
        actorId: user.sub,
        actorEmail: user.email ?? 'unknown',
        actorRole: user.role ?? 'unknown',
        reason: 'doc4_resend',
        detail: { applicationId, itemId },
      });
    } catch (err) {
      this.logger.error('Audit log write failed', err as Error);
    }
    return { ok: true, remindedAt };
  }

  /**
   * Writes a new `documents` array together with the stage transition it
   * triggers, in one atomic conditional `UPDATE ... WHERE stage = :from AND
   * documents = :prev` - the same optimistic-concurrency shape
   * `writeDocuments()`/`applyDecision()` already use, combined into a
   * single write so the document write and the stage advance can never be
   * observed apart. `affected !== 1` means another request already changed
   * the stage or the documents array first.
   */
  private async writeDocumentsAndStage(
    applicationId: string,
    fromStage: ApplicationStage,
    prevDocuments: DocumentItem[] | null,
    nextDocuments: DocumentItem[],
    toStage: ApplicationStage,
  ): Promise<boolean> {
    const qb = this.applications
      .createQueryBuilder()
      .update(ApplicationEntity)
      .set({
        documents: nextDocuments,
        stage: toStage,
        stageEnteredAt: new Date(),
      })
      .where('id = :id AND stage = :fromStage', {
        id: applicationId,
        fromStage,
      });
    if (prevDocuments === null) {
      qb.andWhere('documents IS NULL');
    } else {
      qb.andWhere('documents = CAST(:prev AS jsonb)', {
        prev: JSON.stringify(prevDocuments),
      });
    }
    const result = await qb.execute();
    return result.affected === 1;
  }

  /**
   * Writes the decision with a conditional `WHERE stage = 'Approval' AND
   * recommendation ->> 'recommendedAt' = :recommendedAt`, not a plain
   * `findOne` + `save()` - the real race-safe enforcement that only one of
   * two concurrent decide requests on the same application can ever win,
   * the same shape `create()`'s partial unique index already gives the
   * duplicate-open-application rule. Pinning to the exact recommendation
   * read (not just the stage) also closes the narrow window where a
   * `returnToOfficer()` + re-`recommend()` cycle completes between this
   * method's own read and write: the stage alone would still say
   * `'Approval'`, but the recommendation underneath it would have changed.
   * `affected === 0` means either happened - another request already
   * decided it, or the recommendation it was about to decide is stale.
   */
  private async applyDecision(
    id: string,
    recommendedAt: string,
    patch: {
      stage: 'Offer' | 'Declined';
      reviewerId: string;
      declineReasonCode: string | null;
      decidedAt: Date;
      stageEnteredAt: Date;
    },
  ): Promise<void> {
    const result = await this.applications
      .createQueryBuilder()
      .update(ApplicationEntity)
      .set(patch)
      .where(
        "id = :id AND stage = :stage AND recommendation ->> 'recommendedAt' = :recommendedAt",
        { id, stage: 'Approval', recommendedAt },
      )
      .execute();
    if (result.affected !== 1) {
      throw new BadRequestException('Application is not awaiting a decision.');
    }
  }

  /**
   * An officer claims an unassigned, Review-stage application from the
   * Unassigned queue. Race-safe the same way `applyDecision()` is: the
   * actual claim is a conditional `UPDATE ... WHERE stage = 'Review' AND
   * assignee_id IS NULL`, not a `findOne` + `save()`, so two officers
   * racing to pick the same case can never both succeed.
   */
  async pick(
    user: SessionUser,
    applicationId: string,
  ): Promise<PickApplicationResult> {
    if (!UUID_RE.test(applicationId)) throw new NotFoundException();
    let application: ApplicationEntity | null;
    try {
      application = await this.applications.findOne({
        where: { id: applicationId },
      });
    } catch (err) {
      this.logger.error(
        'Application pick failed: store unreachable',
        err as Error,
      );
      throw new ServiceUnavailableException('application_service_unavailable');
    }
    if (!application || application.tenantId !== user.tenantId) {
      throw new NotFoundException();
    }
    if (application.stage !== 'Review') {
      throw new BadRequestException('Application is not awaiting pickup.');
    }
    if (application.assigneeId) {
      return {
        ok: false,
        error: 'This application has already been picked by someone else.',
      };
    }
    const result = await this.applications
      .createQueryBuilder()
      .update(ApplicationEntity)
      .set({ assigneeId: user.sub, assignedAt: new Date() })
      .where('id = :id AND stage = :stage AND assignee_id IS NULL', {
        id: applicationId,
        stage: 'Review',
      })
      .execute();
    if (result.affected !== 1) {
      return {
        ok: false,
        error: 'This application has already been picked by someone else.',
      };
    }
    return { ok: true };
  }

  /**
   * The owning officer recommends a decision on a `Review`-stage
   * application, moving it to `Approval`. Ported from the simulated
   * console's `recommend()`/`overrideLevel()` - see design.md. Race-safe
   * the same way `pick()` is: the actual write is a conditional `UPDATE ...
   * WHERE stage = 'Review' AND assignee_id = :officerId`.
   */
  async recommend(
    user: SessionUser,
    applicationId: string,
    dto: RecommendApplicationDto,
  ): Promise<RecommendApplicationResult> {
    if (!UUID_RE.test(applicationId)) throw new NotFoundException();
    let application: ApplicationEntity | null;
    try {
      application = await this.applications.findOne({
        where: { id: applicationId },
      });
    } catch (err) {
      this.logger.error(
        'Application recommendation failed: store unreachable',
        err as Error,
      );
      throw new ServiceUnavailableException('application_service_unavailable');
    }
    if (!application || application.tenantId !== user.tenantId) {
      throw new NotFoundException();
    }
    if (application.stage !== 'Review') {
      throw new BadRequestException(
        'Application is not awaiting a recommendation.',
      );
    }
    if (application.assigneeId !== user.sub) {
      return {
        ok: false,
        error: 'Only the owning officer can recommend a decision.',
      };
    }

    const product = PRODUCTS[application.productCode as keyof typeof PRODUCTS];
    let decision = dto.decision;
    let amount =
      dto.amount ?? (decision === 'decline' ? application.amount : NaN);
    let tenor = dto.tenor;
    // Only a counter-offer's amount/tenor actually matter here - "approve"
    // and "decline" are both forced to the application's own amount/tenor
    // below regardless of what was submitted, so there's nothing to bounds-
    // check for them (the application's own amount already passed this same
    // check at submission time, in create()).
    if (decision === 'counter') {
      if (!(amount >= product.min && amount <= product.max)) {
        return {
          ok: false,
          error: `Amount must be between ${formatPeso(product.min)} and ${formatPeso(product.max)}.`,
        };
      }
      if (!(tenor >= product.tenorMin && tenor <= product.tenorMax)) {
        return {
          ok: false,
          error: `Tenor must be ${product.tenorMin} to ${product.tenorMax} months.`,
        };
      }
    }
    if (decision === 'approve' || decision === 'decline') {
      amount = application.amount;
      tenor = application.tenor;
    } else if (
      decision === 'counter' &&
      amount === application.amount &&
      tenor === application.tenor
    ) {
      decision = 'approve';
    }

    const ai = aiRecommendation(
      application.decision,
      application.amount,
      application.tenor,
      application.income,
    );
    const flip = decision === 'decline';
    const differs =
      flip ||
      (decision !== 'decline' &&
        (!ai || amount !== ai.amount || tenor !== ai.tenor));
    const gap = ai ? Math.abs(amount - ai.amount) : 0;
    const overrideLevel: 'above' | 'below' | null = differs
      ? flip || gap >= OVERRIDE_THRESHOLD
        ? 'above'
        : 'below'
      : null;
    if (
      differs &&
      (!dto.reasonCode ||
        !(OVERRIDE_REASON_CODES as readonly string[]).includes(dto.reasonCode))
    ) {
      return {
        ok: false,
        error: `This differs from the AI recommendation. Choose a reason: ${OVERRIDE_REASON_CODES.join(', ')}.`,
      };
    }

    const recommendation: Recommendation = {
      by: user.sub,
      decision,
      amount,
      tenor,
      reasonCode: differs ? (dto.reasonCode ?? null) : null,
      overrideLevel,
      note: dto.note ?? null,
      recommendedAt: new Date().toISOString(),
    };
    const result = await this.applications
      .createQueryBuilder()
      .update(ApplicationEntity)
      .set({
        recommendation,
        stage: 'Approval',
        assigneeId: null,
        stageEnteredAt: new Date(),
      })
      .where('id = :id AND stage = :stage AND assignee_id = :officerId', {
        id: applicationId,
        stage: 'Review',
        officerId: user.sub,
      })
      .execute();
    if (result.affected !== 1) {
      return {
        ok: false,
        error: 'Application is not awaiting a recommendation.',
      };
    }
    return { ok: true, stage: 'Approval', overrideLevel };
  }

  /**
   * An approver sends an `Approval`-stage application back to the officer
   * who recommended it, clearing the recommendation. Race-safe the same way
   * every other stage transition here is.
   */
  async returnToOfficer(
    user: SessionUser,
    applicationId: string,
  ): Promise<ReturnToOfficerResult> {
    if (!UUID_RE.test(applicationId)) throw new NotFoundException();
    let application: ApplicationEntity | null;
    try {
      application = await this.applications.findOne({
        where: { id: applicationId },
      });
    } catch (err) {
      this.logger.error(
        'Application return failed: store unreachable',
        err as Error,
      );
      throw new ServiceUnavailableException('application_service_unavailable');
    }
    if (!application || application.tenantId !== user.tenantId) {
      throw new NotFoundException();
    }
    if (application.stage !== 'Approval' || !application.recommendation) {
      throw new BadRequestException('Application is not in Approval.');
    }
    const officerId = application.recommendation.by;
    const result = await this.applications
      .createQueryBuilder()
      .update(ApplicationEntity)
      .set({
        stage: 'Review',
        assigneeId: officerId,
        recommendation: null,
        stageEnteredAt: new Date(),
      })
      .where('id = :id AND stage = :stage', {
        id: applicationId,
        stage: 'Approval',
      })
      .execute();
    if (result.affected !== 1) {
      return { ok: false, error: 'Application is not in Approval.' };
    }
    return { ok: true };
  }

  /**
   * An officer pauses a `Review`-stage application on the borrower,
   * recording a checklist and message. Race-safe the same way `pick()` and
   * `applyDecision()` are: the stage change is a conditional `UPDATE ...
   * WHERE stage = 'Review'`, not a `findOne` + `save()`.
   */
  async requestInfo(
    user: SessionUser,
    applicationId: string,
    dto: RequestInfoDto,
  ): Promise<RequestInfoResult> {
    if (!UUID_RE.test(applicationId)) throw new NotFoundException();
    let application: ApplicationEntity | null;
    try {
      application = await this.applications.findOne({
        where: { id: applicationId },
      });
    } catch (err) {
      this.logger.error(
        'Application info request failed: store unreachable',
        err as Error,
      );
      throw new ServiceUnavailableException('application_service_unavailable');
    }
    if (!application || application.tenantId !== user.tenantId) {
      throw new NotFoundException();
    }
    if (application.stage !== 'Review') {
      throw new BadRequestException(
        'Application is not awaiting review, so information cannot be requested.',
      );
    }
    const result = await this.applications
      .createQueryBuilder()
      .update(ApplicationEntity)
      .set({
        stage: 'Info requested',
        infoRequestItems: dto.items,
        infoRequestMessage: dto.message,
        stageEnteredAt: new Date(),
      })
      .where('id = :id AND stage = :stage', {
        id: applicationId,
        stage: 'Review',
      })
      .execute();
    if (result.affected !== 1) {
      return {
        ok: false,
        error:
          'Application is not awaiting review, so information cannot be requested.',
      };
    }
    return { ok: true };
  }

  /**
   * An officer marks an `Info requested` application resolved, returning it
   * to `Review` - a manual stand-in for a real borrower response, since
   * document upload doesn't exist yet (see design.md's non-goals).
   */
  async resolveInfo(
    user: SessionUser,
    applicationId: string,
  ): Promise<ResolveInfoResult> {
    if (!UUID_RE.test(applicationId)) throw new NotFoundException();
    let application: ApplicationEntity | null;
    try {
      application = await this.applications.findOne({
        where: { id: applicationId },
      });
    } catch (err) {
      this.logger.error(
        'Application info resolve failed: store unreachable',
        err as Error,
      );
      throw new ServiceUnavailableException('application_service_unavailable');
    }
    if (!application || application.tenantId !== user.tenantId) {
      throw new NotFoundException();
    }
    if (application.stage !== 'Info requested') {
      throw new BadRequestException('Application is not awaiting information.');
    }
    const result = await this.applications
      .createQueryBuilder()
      .update(ApplicationEntity)
      .set({
        stage: 'Review',
        infoRequestItems: null,
        infoRequestMessage: null,
        stageEnteredAt: new Date(),
      })
      .where('id = :id AND stage = :stage', {
        id: applicationId,
        stage: 'Info requested',
      })
      .execute();
    if (result.affected !== 1) {
      return {
        ok: false,
        error: 'Application is not awaiting information.',
      };
    }
    return { ok: true };
  }

  /**
   * BKG-1's pre-booking checklist, read-only - every item here is a real
   * check against the same data `submitBooking()` itself enforces
   * (reaching `Booking` stage already implies approvals-complete and
   * documents-signed; KYC validity and disbursement-account verification
   * are the two checks `submitBooking()` only runs at submit time). This
   * lets a `Booking`-stage application's checklist be shown - and its
   * submit action gated - before the user ever clicks submit, rather than
   * only surfacing a failure after the fact.
   */
  async bookingChecklist(
    user: SessionUser,
    applicationId: string,
  ): Promise<BookingChecklistResult> {
    if (!UUID_RE.test(applicationId)) throw new NotFoundException();
    let application: ApplicationEntity | null;
    let borrower: UserEntity | null;
    try {
      application = await this.applications.findOne({
        where: { id: applicationId },
      });
      borrower = application
        ? await this.users.findOne({
            where: { id: application.borrowerId },
          })
        : null;
    } catch (err) {
      this.logger.error(
        'Booking checklist failed: store unreachable',
        err as Error,
      );
      throw new ServiceUnavailableException('application_service_unavailable');
    }
    if (!application || application.tenantId !== user.tenantId) {
      throw new NotFoundException();
    }
    if (
      application.stage !== 'Booking' &&
      application.stage !== 'Pending checker'
    ) {
      return {
        ok: false,
        error: 'This application is not at the booking stage.',
      };
    }

    // `application.decision.outcome` is the ORIGINAL automated pipeline's
    // result and stays 'refer' forever once a human reviews a case - it is
    // never updated by recommend()/decide(). A case that reached this
    // method's own stage guard above (Booking/Pending checker) has, by
    // construction, already passed through Offer with a real grade - via
    // either a straight-through auto-approve or a human recommend+decide
    // approval - so `decision.grade` being set is the correct, stage-
    // machine-backed signal here, not the pipeline's own stale outcome
    // field (which falsely read "no approved offer" for every
    // human-reviewed booking, not just auto-approved ones).
    const approvalsComplete = application.decision.grade != null;
    const approvedAmount =
      application.recommendation?.amount ?? application.amount;
    const approvedTenor =
      application.recommendation?.tenor ?? application.tenor;
    const signed = (application.documents ?? []).filter((d) =>
      CLOSING_SIGNATURE_ITEM_IDS.includes(d.itemId),
    );
    const documentsSigned =
      signed.length === CLOSING_SIGNATURE_ITEM_IDS.length &&
      signed.every((d) => d.status === 'Signed');
    const kycValid = !!borrower && isKycValid(borrower.createdAt);
    const accountVerification =
      await this.coreBanking.verifyDisbursementAccount(
        user.tenantId,
        application.borrowerId,
      );

    return {
      ok: true,
      items: [
        {
          label: 'Approvals complete',
          pass: approvalsComplete,
          value: approvalsComplete
            ? `${formatPeso(approvedAmount)} / ${approvedTenor} months`
            : 'No approved offer',
        },
        {
          label: 'Documents signed',
          pass: documentsSigned,
          value: documentsSigned
            ? 'Agreement, note signed'
            : 'Signatures outstanding',
        },
        {
          label: 'KYC valid within 12 months',
          pass: kycValid,
          value: kycValid
            ? 'Within validity window'
            : "Borrower's registration is more than 12 months old",
        },
        {
          label: 'Disbursement account verified',
          pass: accountVerification.ok,
          value: accountVerification.ok
            ? accountVerification.accountRef
            : accountVerification.reason,
        },
      ],
    };
  }

  /**
   * An `ops`-role user submits a `Booking`-stage application for booking
   * (BKG-2). The pre-booking checklist (approvals complete, closing
   * documents fully signed) is not re-checked here as a separate step - it
   * is already exactly what reaching `Booking` stage means (only
   * `decide()`'s approve path and `signClosingDocuments()`'s all-signed
   * path ever produce it), so the conditional `WHERE stage = 'Booking'`
   * guard below *is* the checklist gate, not a shortcut around it.
   */
  async submitBooking(
    user: SessionUser,
    applicationId: string,
    dto: SubmitBookingDto,
  ): Promise<SubmitBookingResult> {
    if (!UUID_RE.test(applicationId)) throw new NotFoundException();
    let application: ApplicationEntity | null;
    try {
      application = await this.applications.findOne({
        where: { id: applicationId },
      });
    } catch (err) {
      this.logger.error(
        'Booking submission failed: store unreachable',
        err as Error,
      );
      throw new ServiceUnavailableException('application_service_unavailable');
    }
    if (!application || application.tenantId !== user.tenantId) {
      throw new NotFoundException();
    }

    // Resubmission with the same idempotency key is a no-op success, not a
    // second write (BKG-3).
    if (
      application.stage === 'Pending checker' &&
      application.booking?.idempotencyKey === dto.idempotencyKey
    ) {
      return { ok: true, stage: 'Pending checker' };
    }
    if (application.stage !== 'Booking') {
      return { ok: false, error: 'Application is not ready for booking.' };
    }

    let borrower: UserEntity | null;
    try {
      borrower = await this.users.findOne({
        where: { id: application.borrowerId },
      });
    } catch (err) {
      this.logger.error(
        'Booking submission failed: store unreachable',
        err as Error,
      );
      throw new ServiceUnavailableException('application_service_unavailable');
    }
    if (!borrower || !isKycValid(borrower.createdAt)) {
      return {
        ok: false,
        error:
          "Borrower's registration is more than 12 months old; KYC must be revalidated before booking.",
      };
    }

    const accountVerification =
      await this.coreBanking.verifyDisbursementAccount(
        user.tenantId,
        application.borrowerId,
      );
    if (!accountVerification.ok) {
      return {
        ok: false,
        error: `Disbursement account could not be verified: ${accountVerification.reason}`,
      };
    }

    const booking: BookingState = {
      idempotencyKey: dto.idempotencyKey,
      submittedBy: user.sub,
      submittedAt: new Date().toISOString(),
      lastFailureReason: null,
      attempts: application.booking?.attempts ?? 0,
    };
    const result = await this.applications
      .createQueryBuilder()
      .update(ApplicationEntity)
      .set({ stage: 'Pending checker', booking, stageEnteredAt: new Date() })
      .where('id = :id AND stage = :stage', {
        id: applicationId,
        stage: 'Booking',
      })
      .execute();
    if (result.affected !== 1) {
      return { ok: false, error: 'Application is not ready for booking.' };
    }

    try {
      await this.auditLog.record({
        tenantId: user.tenantId,
        action: 'booking_submitted',
        actorId: user.sub,
        actorEmail: user.email ?? 'unknown',
        actorRole: user.role ?? 'unknown',
        reason: 'maker_checker_booking',
        detail: { applicationId },
      });
    } catch (err) {
      this.logger.error('Audit log write failed', err as Error);
    }

    return { ok: true, stage: 'Pending checker' };
  }

  /**
   * A different `opssup`-role user checks a `Pending checker` application
   * (BKG-2). Refuses the original submitter acting as their own checker,
   * same segregation-of-duties shape as `decide()`'s self-approval refusal.
   * On success, creates the loan account via the core-banking adapter and
   * advances to `Disbursed`. On a simulated core-banking failure, records
   * the reason and reverts to `Booking` - the minimal exceptions-queue
   * behavior (BKG-4): a failed booking is simply eligible for resubmission,
   * not stuck in a dead-end state.
   */
  async checkBooking(
    user: SessionUser,
    applicationId: string,
  ): Promise<CheckBookingResult> {
    if (!UUID_RE.test(applicationId)) throw new NotFoundException();
    let application: ApplicationEntity | null;
    try {
      application = await this.applications.findOne({
        where: { id: applicationId },
      });
    } catch (err) {
      this.logger.error(
        'Booking check failed: store unreachable',
        err as Error,
      );
      throw new ServiceUnavailableException('application_service_unavailable');
    }
    if (!application || application.tenantId !== user.tenantId) {
      throw new NotFoundException();
    }
    if (application.stage !== 'Pending checker' || !application.booking) {
      return { ok: false, error: 'No booking is awaiting a check.' };
    }
    if (application.booking.submittedBy === user.sub) {
      try {
        await this.auditLog.record({
          tenantId: user.tenantId,
          action: 'self_check_blocked',
          actorId: user.sub,
          actorEmail: user.email ?? 'unknown',
          actorRole: user.role ?? 'unknown',
          reason: 'segregation_of_duties',
          detail: { applicationId },
        });
      } catch (err) {
        this.logger.error('Audit log write failed', err as Error);
      }
      return {
        ok: false,
        error: 'You submitted this booking. A different user must check it.',
      };
    }

    const grade = application.decision.grade;
    if (!grade) {
      return { ok: false, error: 'Application has no approved terms yet.' };
    }
    // A counter-offer's approved terms live only on `recommendation` (same
    // reasoning as `disclosureForBorrower()`); a straight auto-approve never
    // sets `recommendation` at all, so the application's own original
    // amount/tenor ARE the approved terms in that case.
    const principal = application.recommendation?.amount ?? application.amount;
    const tenor = application.recommendation?.tenor ?? application.tenor;

    const created = await this.coreBanking.createAccount({
      tenantId: user.tenantId,
      applicationId: application.id,
      borrowerId: application.borrowerId,
      productCode: application.productCode as ProductCode,
      principal,
      tenor,
      grade,
    });

    if (!created.ok) {
      const booking: BookingState = {
        ...application.booking,
        lastFailureReason: created.reason,
        attempts: (application.booking.attempts ?? 0) + 1,
      };
      await this.applications
        .createQueryBuilder()
        .update(ApplicationEntity)
        .set({ stage: 'Booking', booking, stageEnteredAt: new Date() })
        .where('id = :id AND stage = :stage', {
          id: applicationId,
          stage: 'Pending checker',
        })
        .execute();
      try {
        await this.auditLog.record({
          tenantId: user.tenantId,
          action: 'booking_check_failed',
          actorId: user.sub,
          actorEmail: user.email ?? 'unknown',
          actorRole: user.role ?? 'unknown',
          reason: created.reason,
          detail: { applicationId },
        });
      } catch (err) {
        this.logger.error('Audit log write failed', err as Error);
      }
      return { ok: false, error: created.reason };
    }

    const result = await this.applications
      .createQueryBuilder()
      .update(ApplicationEntity)
      .set({ stage: 'Disbursed', stageEnteredAt: new Date() })
      .where('id = :id AND stage = :stage', {
        id: applicationId,
        stage: 'Pending checker',
      })
      .execute();
    if (result.affected !== 1) {
      return {
        ok: false,
        error:
          'This application changed in the meantime. Reload and try again.',
      };
    }

    try {
      await this.auditLog.record({
        tenantId: user.tenantId,
        action: 'booking_checked',
        actorId: user.sub,
        actorEmail: user.email ?? 'unknown',
        actorRole: user.role ?? 'unknown',
        reason: 'maker_checker_booking',
        detail: { applicationId, loanNo: created.account.loanNo },
      });
    } catch (err) {
      this.logger.error('Audit log write failed', err as Error);
    }

    return { ok: true, stage: 'Disbursed', loanNo: created.account.loanNo };
  }
}
