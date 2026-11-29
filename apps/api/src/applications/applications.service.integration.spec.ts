import 'reflect-metadata';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  BadRequestException,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { DataSource, Repository } from 'typeorm';
import {
  disclosure,
  formatGovernmentId,
  formatPeso,
  maskGovernmentId,
  simulateGovernmentIdNumber,
} from '@aim-ready/core';

import { UserEntity } from '../users/user.entity';
import { AuditLogEntity } from '../audit-log/audit-log.entity';
import { AuditLogService } from '../audit-log/audit-log.service';
import { TenantConfigEntity } from '../tenant-config/tenant-config.entity';
import { TenantConfigService } from '../tenant-config/tenant-config.service';
import { LoanAccountEntity } from '../core-banking/loan-account.entity';
import { CoreBankingService } from '../core-banking/core-banking.service';
import { DocumentStorageService } from './document-storage.service';
import { DocumentTemplateService } from './document-template.service';
import { DocumentSigningService } from './document-signing.service';
import { BorrowerProfileEntity } from './borrower-profile.entity';
import { ApplicationEntity, type Recommendation } from './application.entity';
import { ApplicationDraftEntity } from './application-draft.entity';
import { ConsentEntity, type ConsentChannel } from './consent.entity';
import { ApplicationsService } from './applications.service';
import type { CreateApplicationDto } from './dto/create-application.dto';
import type { CreateBranchApplicationDto } from './dto/create-branch-application.dto';
import {
  DECLINE_REASON_CODES,
  GRADE_RATE,
  INFO_REQUEST_ITEM_IDS,
  OVERRIDE_REASON_CODES,
  OVERRIDE_THRESHOLD,
  PRODUCTS,
  SLA_HOURS,
} from './policy';

/**
 * Counts how many of two genuinely concurrent calls to a stage-guarded
 * action actually won, tolerating either correct way a loser can report
 * losing. Several of these actions (`pick`, `recommend`, `requestInfo`,
 * `resolveInfo`) each do an initial stage check against a `findOne()` read
 * taken before the race-safe conditional UPDATE - under real interleaving,
 * a losing concurrent call can either (a) still see the pre-race stage on
 * its own read and lose at the atomic UPDATE (`affected !== 1`, a returned
 * `{ ok: false }`), or (b) read *after* the winner's write has already
 * landed and fail the earlier stage check instead (a thrown
 * `BadRequestException`). Both are the same correct outcome - exactly one
 * caller wins - so `Promise.all` (which rejects the whole array on any
 * single rejection) is the wrong tool for this assertion; `Promise.allSettled`
 * plus this helper is what actually asserts "exactly one won" regardless of
 * which way the loser's own call happened to resolve.
 */
async function countWon(calls: Promise<{ ok: boolean }>[]): Promise<number> {
  const settled = await Promise.allSettled(calls);
  return settled.filter((s) => s.status === 'fulfilled' && s.value.ok).length;
}

/**
 * Touches TypeORM against the real local PostgreSQL `aimready_test`
 * database (per AGENTS.md's testing rule: no mocked repository for
 * TypeORM-touching tests). Requires `pnpm --filter api migration:run`
 * to have been run against that database at least once.
 */
describe('ApplicationsService (integration)', () => {
  let dataSource: DataSource;
  let applications: Repository<ApplicationEntity>;
  let consents: Repository<ConsentEntity>;
  let profiles: Repository<BorrowerProfileEntity>;
  let users: Repository<UserEntity>;
  let drafts: Repository<ApplicationDraftEntity>;
  let tenantConfigRepo: Repository<TenantConfigEntity>;
  let tenantConfig: TenantConfigService;
  let auditLogRepo: Repository<AuditLogEntity>;
  let auditLog: AuditLogService;
  let loanAccountRepo: Repository<LoanAccountEntity>;
  let coreBanking: CoreBankingService;
  let documentStorage: DocumentStorageService;
  let documentTemplates: DocumentTemplateService;
  let documentSigning: DocumentSigningService;
  let service: ApplicationsService;

  const TENANT_ID = 'kalinaw';
  let borrowerId: string;

  // Mirrors the seeded default `tenant_config` row - see
  // `configurable-approval-matrix`'s migration.
  const DEFAULT_APPROVER_AUTHORITY = {
    limit: 100_000_000,
    grades: ['A', 'B', 'C'],
  };

  const TEST_FILE_BUFFER = Buffer.from('synthetic-test-file-bytes');

  const validDto = (
    over: Partial<CreateApplicationDto> = {},
  ): CreateApplicationDto => ({
    product: 'PL',
    amount: 15_000_000, // ₱150,000
    tenor: 24,
    income: 6_800_000,
    obligations: 750_000,
    purpose: 'Home improvement',
    consentCredit: true,
    consentData: true,
    consentTerms: true,
    ...over,
  });

  const BRANCH_TEST_EMAILS = [
    'branch-walkin-test@email.com',
    'branch-returning-test@email.com',
  ];

  const EXTRA_TEST_EMAILS = [
    'other-borrower@email.com',
    'other-tenant-borrower@email.com',
    'branch-scoping-other-borrower@kalinaw.test',
    'branch-scoping-test@kalinaw.test',
    'branch-unconfigured-test@kalinaw.test',
    'branch-scoped-customer@email.com',
    'branch-officer-scoped-test@kalinaw.test',
    'checklist-officer@kalinaw.test',
    'checklist-approver@kalinaw.test',
  ];

  const validBranchDto = (
    over: Partial<CreateBranchApplicationDto> = {},
  ): CreateBranchApplicationDto => ({
    ...validDto(),
    customerEmail: 'branch-walkin-test@email.com',
    customerName: 'Walk-in Customer',
    customerAge: 30,
    ...over,
  });

  let storageDir: string;

  beforeAll(async () => {
    storageDir = await mkdtemp(join(tmpdir(), 'wbl-test-documents-'));
    process.env.DOCUMENT_STORAGE_DIR = storageDir;
    documentStorage = new DocumentStorageService();
    documentTemplates = new DocumentTemplateService();
    documentSigning = new DocumentSigningService();
    dataSource = new DataSource({
      type: 'postgres',
      host: process.env.DB_HOST ?? '127.0.0.1',
      port: Number(process.env.DB_PORT ?? 5432),
      username: process.env.DB_USERNAME ?? 'aimready',
      password: process.env.DB_PASSWORD ?? 'aimready_dev',
      database: process.env.DB_NAME ?? 'aimready_test',
      entities: [
        UserEntity,
        ApplicationEntity,
        ConsentEntity,
        BorrowerProfileEntity,
        ApplicationDraftEntity,
        TenantConfigEntity,
        AuditLogEntity,
        LoanAccountEntity,
      ],
      synchronize: false,
    });
    await dataSource.initialize();
    applications = dataSource.getRepository(ApplicationEntity);
    consents = dataSource.getRepository(ConsentEntity);
    profiles = dataSource.getRepository(BorrowerProfileEntity);
    users = dataSource.getRepository(UserEntity);
    drafts = dataSource.getRepository(ApplicationDraftEntity);
    tenantConfigRepo = dataSource.getRepository(TenantConfigEntity);
    tenantConfig = new TenantConfigService(tenantConfigRepo);
    auditLogRepo = dataSource.getRepository(AuditLogEntity);
    auditLog = new AuditLogService(auditLogRepo);
    loanAccountRepo = dataSource.getRepository(LoanAccountEntity);
    coreBanking = new CoreBankingService(loanAccountRepo, tenantConfig);
    service = new ApplicationsService(
      applications,
      consents,
      profiles,
      users,
      drafts,
      dataSource,
      tenantConfig,
      auditLog,
      coreBanking,
      documentStorage,
      documentTemplates,
      documentSigning,
    );
  });

  afterAll(async () => {
    await dataSource.destroy();
    await rm(storageDir, { recursive: true, force: true });
  });

  beforeEach(async () => {
    // Scoped to this file's own test email's user id, not a blanket DELETE -
    // Jest runs spec files in parallel workers by default, and an unscoped
    // delete here would raze another file's concurrently-running test data
    // the same way an earlier version of auth.service.integration.spec.ts's
    // cleanup did before it was scoped for the same reason. Looked up by
    // email (not the in-memory `borrowerId`) so a stale row left by an
    // interrupted previous run is still cleaned up.
    const priorId = (
      await users.findOne({
        where: { email: 'app-intake-test@email.com' },
      })
    )?.id;
    if (priorId) {
      await consents.query(
        'DELETE FROM consents WHERE application_id IN (SELECT id FROM applications WHERE borrower_id = $1)',
        [priorId],
      );
      await loanAccountRepo.query(
        'DELETE FROM loan_account WHERE application_id IN (SELECT id FROM applications WHERE borrower_id = $1)',
        [priorId],
      );
      await applications.query(
        'DELETE FROM applications WHERE borrower_id = $1',
        [priorId],
      );
      await profiles.query('DELETE FROM borrower_profiles WHERE user_id = $1', [
        priorId,
      ]);
      await users.query('DELETE FROM users WHERE id = $1', [priorId]);
    }

    // Same scoped cleanup, for the customer emails `createBranchAssisted`'s
    // own tests provision - see the comment above for why this is scoped by
    // email rather than a blanket DELETE.
    for (const email of [...BRANCH_TEST_EMAILS, ...EXTRA_TEST_EMAILS]) {
      const id = (await users.findOne({ where: { email } }))?.id;
      if (!id) continue;
      await consents.query(
        'DELETE FROM consents WHERE application_id IN (SELECT id FROM applications WHERE borrower_id = $1)',
        [id],
      );
      await applications.query(
        'DELETE FROM applications WHERE borrower_id = $1',
        [id],
      );
      await profiles.query('DELETE FROM borrower_profiles WHERE user_id = $1', [
        id,
      ]);
      await users.query('DELETE FROM users WHERE id = $1', [id]);
    }

    const user = await users.save(
      users.create({
        tenantId: TENANT_ID,
        email: 'app-intake-test@email.com',
        passwordHash: 'unused-in-this-test',
        appScope: 'borrower',
        role: 'borrower',
        name: 'Test Borrower',
      }),
    );
    borrowerId = user.id;
    // Reset the shared tenant_config row, since DEC-7's kill-switch/bureau-
    // down tests and configurable-approval-matrix's own tests mutate it and
    // must never leak into an unrelated test.
    await tenantConfigRepo.update(
      { tenantId: TENANT_ID },
      {
        killSwitch: false,
        bureauDown: false,
        coreBankingDown: false,
        approverAmountLimit: DEFAULT_APPROVER_AUTHORITY.limit,
        approverGrades: DEFAULT_APPROVER_AUTHORITY.grades,
      },
    );
    await profiles.save(
      profiles.create({
        userId: borrowerId,
        tenantId: TENANT_ID,
        age: 36,
        bureau: 'Full file',
        yearsAsCustomer: 7,
        stable: true,
        sanctions: false,
        defaulted: false,
        bureauScore: 650,
        tradeLines: 1,
        utilisationPct: 0,
        delinquencies: 0,
        depositBalance: 5_000_000,
        monthlyInflows: 3_000_000,
        existingLoans: 0,
        governmentIdNumber: simulateGovernmentIdNumber(borrowerId),
      }),
    );
  });

  const user = () => ({ sub: borrowerId, tenantId: TENANT_ID });

  it('rejects a submission missing a consent, naming it, and creates no application', async () => {
    const result = await service.create(
      user(),
      validDto({ consentTerms: false }),
    );
    expect(result).toEqual({
      ok: false,
      error: 'Please provide the terms and conditions.',
    });
    expect(await applications.count()).toBe(0);
  });

  it('rejects an amount outside the product limits, with the actual limits in the error', async () => {
    const result = await service.create(
      user(),
      validDto({ product: 'SL', amount: 100_000_000 }),
    );
    expect(result).toEqual({
      ok: false,
      error: 'Enter an amount between ₱10,000 and ₱300,000.',
    });
  });

  it('rejects a tenor outside the product limits, with the actual limits in the error', async () => {
    const result = await service.create(user(), validDto({ tenor: 48 }));
    expect(result).toEqual({
      ok: false,
      error: 'Enter a term between 6 and 36 months.',
    });
  });

  it('captures all three consents with their own timestamp and terms version', async () => {
    const result = await service.create(user(), validDto());
    if (!result.ok) throw new Error('expected success');
    const rows = await consents.find({
      where: { applicationId: result.applicationId },
    });
    expect(rows).toHaveLength(3);
    expect(rows.map((r) => r.kind).sort()).toEqual([
      'credit_check',
      'data_processing',
      'terms',
    ]);
    rows.forEach((r) => {
      expect(r.capturedAt).toBeInstanceOf(Date);
      expect(r.termsVersion).toBe('v3.2');
      expect(r.channel).toBe('digital');
    });
  });

  it('blocks a second open application for the same product, naming the existing one', async () => {
    const first = await service.create(user(), validDto());
    if (!first.ok) throw new Error('expected success');
    const second = await service.create(user(), validDto());
    expect(second).toEqual({
      ok: false,
      error: `You already have an open personal loan application (${first.applicationId}).`,
    });
  });

  it('allows a new application once the prior one is closed', async () => {
    const first = await service.create(user(), validDto());
    if (!first.ok) throw new Error('expected success');
    await service.close(user(), first.applicationId, 'Disbursed');
    const second = await service.create(user(), validDto());
    expect(second.ok).toBe(true);
  });

  it('still blocks a second open application while the first is mid-closing (Documentation/Booking)', async () => {
    // DOC-4: `Documentation`/`Booking` were added to `OPEN_STAGES` precisely
    // so this stays blocked - a borrower shouldn't be able to start a
    // second application for the same product while an earlier one hasn't
    // reached a terminal stage yet.
    const first = await service.create(user(), validDto());
    if (!first.ok) throw new Error('expected success');
    await applications.update(
      { id: first.applicationId },
      { stage: 'Documentation' },
    );
    const second = await service.create(user(), validDto());
    expect(second).toEqual({
      ok: false,
      error: `You already have an open personal loan application (${first.applicationId}).`,
    });

    await applications.update(
      { id: first.applicationId },
      { stage: 'Booking' },
    );
    const third = await service.create(user(), validDto());
    expect(third).toEqual({
      ok: false,
      error: `You already have an open personal loan application (${first.applicationId}).`,
    });
  });

  it('still blocks a second open application while the first is awaiting a booking check (Pending checker)', async () => {
    // BKG-2: 'Pending checker' was added to `OPEN_STAGES` for the same
    // reason 'Documentation'/'Booking' were - an application mid-booking
    // hasn't reached a terminal stage yet either.
    const first = await service.create(user(), validDto());
    if (!first.ok) throw new Error('expected success');
    await applications.update(
      { id: first.applicationId },
      { stage: 'Pending checker' },
    );
    const second = await service.create(user(), validDto());
    expect(second).toEqual({
      ok: false,
      error: `You already have an open personal loan application (${first.applicationId}).`,
    });
  });

  it('enforces the duplicate-open-application rule at the database level too (race-safety)', async () => {
    // Bypasses the service's own pre-check to prove the partial unique index
    // itself blocks a second open row for the same tenant/borrower/product -
    // the real enforcement point for two concurrent submissions racing past
    // that pre-check at the same time.
    const row = {
      tenantId: TENANT_ID,
      borrowerId,
      productCode: 'PL',
      amount: 15_000_000,
      tenor: 24,
      income: 6_800_000,
      obligations: 750_000,
      purpose: 'Home improvement',
      stage: 'Review' as const,
      decision: {} as never,
    };
    await applications.save(applications.create(row));
    await expect(applications.save(applications.create(row))).rejects.toThrow();
  });

  it('does not block a brand-new open application once prior ones for the same product are terminal (partial index is correctly scoped)', async () => {
    // Direct inserts, bypassing the service, to prove the index itself -
    // not just the service's pre-check - only constrains open-stage rows.
    // If this were a blanket unique constraint on (tenant, borrower,
    // product) rather than a partial one, every insert past the first
    // would fail regardless of stage.
    const base = {
      tenantId: TENANT_ID,
      borrowerId,
      productCode: 'PL',
      amount: 15_000_000,
      tenor: 24,
      income: 6_800_000,
      obligations: 750_000,
      purpose: 'Home improvement',
      decision: {} as never,
    };
    await applications.save(
      applications.create({ ...base, stage: 'Disbursed' as const }),
    );
    await applications.save(
      applications.create({ ...base, stage: 'Declined' as const }),
    );
    await applications.save(
      applications.create({ ...base, stage: 'Withdrawn' as const }),
    );
    await expect(
      applications.save(
        applications.create({ ...base, stage: 'Review' as const }),
      ),
    ).resolves.toBeDefined();
    expect(
      await applications.count({ where: { borrowerId, productCode: 'PL' } }),
    ).toBe(4);
  });

  it('runs the decision pipeline and persists an immutable decision record (auto-approve)', async () => {
    const result = await service.create(user(), validDto());
    if (!result.ok) throw new Error('expected success');
    expect(result.decision.outcome).toBe('approve');
    const stored = await applications.findOne({
      where: { id: result.applicationId },
    });
    expect(stored?.decision).toEqual(result.decision);
    expect(stored?.stage).toBe('Offer');
  });

  it('declines on a policy knockout with no score computed', async () => {
    await profiles.update({ userId: borrowerId }, { age: 17 });
    const result = await service.create(user(), validDto());
    if (!result.ok) throw new Error('expected success');
    expect(result.decision.outcome).toBe('decline');
    expect(result.decision.score).toBeNull();
    const stored = await applications.findOne({
      where: { id: result.applicationId },
    });
    expect(stored?.stage).toBe('Declined');
  });

  it('refers a submission above the product auto-approval limit, with no knockout', async () => {
    // Personal loan auto-limit is ₱200,000 (policy.ts); within the product's
    // own ₱500,000 max, so this clears every validation check but still
    // trips the "limit" referral trigger.
    const result = await service.create(
      user(),
      validDto({ amount: 25_000_000 }),
    );
    if (!result.ok) throw new Error('expected success');
    expect(result.decision.outcome).toBe('refer');
    expect(result.decision.trigger).toContain(
      'Amount above auto-approval limit',
    );
    const stored = await applications.findOne({
      where: { id: result.applicationId },
    });
    expect(stored?.stage).toBe('Review');
  });

  it('refers every new submission to manual review once the kill switch is on', async () => {
    await tenantConfig.set(TENANT_ID, { killSwitch: true });
    const result = await service.create(user(), validDto());
    if (!result.ok) throw new Error('expected success');
    expect(result.decision.outcome).toBe('refer');
    expect(result.decision.trigger).toContain(
      'Kill switch on: all new cases to manual review',
    );
  });

  it('refers every new submission to manual review while the bureau is marked down', async () => {
    await tenantConfig.set(TENANT_ID, { bureauDown: true });
    const result = await service.create(user(), validDto());
    if (!result.ok) throw new Error('expected success');
    expect(result.decision.outcome).toBe('refer');
    expect(result.decision.trigger).toContain(
      'Credit bureau unavailable: routed to manual review',
    );
  });

  it('leaves an already-decided application unaffected by a later kill-switch toggle', async () => {
    const result = await service.create(user(), validDto());
    if (!result.ok) throw new Error('expected success');
    await tenantConfig.set(TENANT_ID, { killSwitch: true });
    const stored = await applications.findOne({
      where: { id: result.applicationId },
    });
    expect(stored?.decision.outcome).toBe('approve');
  });

  it("leaves a persisted decision record unchanged after the application's stage changes later", async () => {
    const result = await service.create(user(), validDto());
    if (!result.ok) throw new Error('expected success');
    await service.close(user(), result.applicationId, 'Disbursed');
    const stored = await applications.findOne({
      where: { id: result.applicationId },
    });
    expect(stored?.decision).toEqual(result.decision);
  });

  it('carries the tenant identifier on every write', async () => {
    const result = await service.create(user(), validDto());
    if (!result.ok) throw new Error('expected success');
    const app = await applications.findOne({
      where: { id: result.applicationId },
    });
    expect(app?.tenantId).toBe(TENANT_ID);
  });

  it("refuses to close another borrower's application, the same as a missing one (no enumeration)", async () => {
    const result = await service.create(user(), validDto());
    if (!result.ok) throw new Error('expected success');
    await expect(
      service.close(
        { sub: 'someone-else', tenantId: TENANT_ID },
        result.applicationId,
        'Disbursed',
      ),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it('refuses to disburse an application that was referred, not approved', async () => {
    // Amount above PL's ₱200,000 auto-approval limit always triggers referral.
    const result = await service.create(
      user(),
      validDto({ amount: 49_000_000 }),
    );
    if (!result.ok) throw new Error('expected success');
    expect(result.decision.outcome).not.toBe('approve');
    await expect(
      service.close(user(), result.applicationId, 'Disbursed'),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('refuses to close an application that is already closed', async () => {
    const result = await service.create(user(), validDto());
    if (!result.ok) throw new Error('expected success');
    await service.close(user(), result.applicationId, 'Disbursed');
    await expect(
      service.close(user(), result.applicationId, 'Disbursed'),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('throws a distinct failure when the application store is unreachable', async () => {
    const brokenProfiles = {
      findOne: () => Promise.reject(new Error('connection refused')),
    } as unknown as Repository<BorrowerProfileEntity>;
    const brokenService = new ApplicationsService(
      applications,
      consents,
      brokenProfiles,
      users,
      drafts,
      dataSource,
      tenantConfig,
      auditLog,
      coreBanking,
      documentStorage,
      documentTemplates,
      documentSigning,
    );
    await expect(
      brokenService.create(user(), validDto()),
    ).rejects.toBeInstanceOf(ServiceUnavailableException);
  });

  describe('staff read access', () => {
    it("lists only the caller's tenant applications", async () => {
      await service.create(user(), validDto());
      const other = await applications.save(
        applications.create({
          tenantId: 'another-tenant',
          borrowerId,
          productCode: 'PL',
          amount: 15_000_000,
          tenor: 24,
          income: 6_800_000,
          obligations: 750_000,
          purpose: 'Home improvement',
          stage: 'Review' as const,
          decision: { outcome: 'refer' } as never,
        }),
      );
      const rows = await service.findAllForTenant(user(), {});
      expect(rows.every((r) => r.id !== other.id)).toBe(true);
      expect(rows.length).toBeGreaterThan(0);
    });

    it('filters the list by stage and by product', async () => {
      const result = await service.create(user(), validDto());
      if (!result.ok) throw new Error('expected success');
      const byStage = await service.findAllForTenant(user(), {
        stage: 'Declined',
      });
      expect(
        byStage.find((r) => r.id === result.applicationId),
      ).toBeUndefined();
      const byProduct = await service.findAllForTenant(user(), {
        product: 'SL',
      });
      expect(
        byProduct.find((r) => r.id === result.applicationId),
      ).toBeUndefined();
    });

    it("returns the full decision record and consents for the caller's tenant", async () => {
      const result = await service.create(user(), validDto());
      if (!result.ok) throw new Error('expected success');
      const detail = await service.findOneForTenant(
        TENANT_ID,
        result.applicationId,
      );
      expect(detail.decision).toEqual(result.decision);
      expect(detail.consents).toHaveLength(3);
      expect(detail.consents.map((c) => c.kind).sort()).toEqual([
        'credit_check',
        'data_processing',
        'terms',
      ]);
    });

    it('includes bureau-detail and relationship data, with the government ID masked', async () => {
      const result = await service.create(user(), validDto());
      if (!result.ok) throw new Error('expected success');
      const detail = await service.findOneForTenant(
        TENANT_ID,
        result.applicationId,
      );
      expect(detail.borrowerProfile).toEqual({
        bureauScore: 650,
        tradeLines: 1,
        utilisationPct: 0,
        delinquencies: 0,
        depositBalance: 5_000_000,
        monthlyInflows: 3_000_000,
        existingLoans: 0,
        governmentIdMasked: maskGovernmentId(
          simulateGovernmentIdNumber(borrowerId),
        ),
      });
    });

    it('seeds a Missing checklist from the applicant type, Payslip for a stable income history', async () => {
      const result = await service.create(user(), validDto());
      if (!result.ok) throw new Error('expected success');
      const detail = await service.findOneForTenant(
        TENANT_ID,
        result.applicationId,
      );
      expect(detail.documents).toEqual([
        {
          itemId: 'gov-id',
          label: 'Government ID',
          status: 'Missing',
          downloadable: false,
          remindedAt: null,
        },
        {
          itemId: 'income-proof',
          label: 'Payslip',
          status: 'Missing',
          downloadable: false,
          remindedAt: null,
        },
      ]);
    });

    it('seeds Business permit instead of Payslip for a borrower without a stable income history', async () => {
      await profiles.update({ userId: borrowerId }, { stable: false });
      const result = await service.create(user(), validDto());
      if (!result.ok) throw new Error('expected success');
      const detail = await service.findOneForTenant(
        TENANT_ID,
        result.applicationId,
      );
      expect(detail.documents).toEqual([
        {
          itemId: 'gov-id',
          label: 'Government ID',
          status: 'Missing',
          downloadable: false,
          remindedAt: null,
        },
        {
          itemId: 'income-proof',
          label: 'Business permit',
          status: 'Missing',
          downloadable: false,
          remindedAt: null,
        },
      ]);
    });

    it('returns no AI recommendation for an auto-approved application', async () => {
      const result = await service.create(user(), validDto());
      if (!result.ok) throw new Error('expected success');
      expect(result.decision.outcome).toBe('approve');
      const detail = await service.findOneForTenant(
        TENANT_ID,
        result.applicationId,
      );
      expect(detail.aiRecommendation).toBeNull();
    });

    it('returns an AI recommendation for a referred application', async () => {
      // Amount above the PL auto-approval limit trips the "limit" referral
      // trigger with no knockout, same fixture as the earlier refer-path test.
      const result = await service.create(
        user(),
        validDto({ amount: 25_000_000 }),
      );
      if (!result.ok) throw new Error('expected success');
      expect(result.decision.outcome).toBe('refer');
      const detail = await service.findOneForTenant(
        TENANT_ID,
        result.applicationId,
      );
      // income ₱68,000 × 1.9 = ₱129,200 -> floored to ₱120,000, below the ₱250,000 applied
      expect(detail.aiRecommendation).toEqual({
        decision: 'approve',
        amount: 12_000_000,
        tenor: 24,
      });
    });

    it("refuses another tenant's application the same way as a missing one", async () => {
      const result = await service.create(user(), validDto());
      if (!result.ok) throw new Error('expected success');
      await expect(
        service.findOneForTenant('another-tenant', result.applicationId),
      ).rejects.toBeInstanceOf(NotFoundException);
    });

    it('throws a distinct failure when the application store is unreachable (list)', async () => {
      const brokenApplications = {
        find: () => Promise.reject(new Error('connection refused')),
      } as unknown as Repository<ApplicationEntity>;
      const brokenService = new ApplicationsService(
        brokenApplications,
        consents,
        profiles,
        users,
        drafts,
        dataSource,
        tenantConfig,
        auditLog,
        coreBanking,
        documentStorage,
        documentTemplates,
        documentSigning,
      );
      await expect(
        brokenService.findAllForTenant(user(), {}),
      ).rejects.toBeInstanceOf(ServiceUnavailableException);
    });

    it('throws a distinct failure when the application store is unreachable (detail)', async () => {
      const brokenApplications = {
        findOne: () => Promise.reject(new Error('connection refused')),
      } as unknown as Repository<ApplicationEntity>;
      const brokenService = new ApplicationsService(
        brokenApplications,
        consents,
        profiles,
        users,
        drafts,
        dataSource,
        tenantConfig,
        auditLog,
        coreBanking,
        documentStorage,
        documentTemplates,
        documentSigning,
      );
      await expect(
        brokenService.findOneForTenant(
          TENANT_ID,
          '11111111-1111-1111-1111-111111111111',
        ),
      ).rejects.toBeInstanceOf(ServiceUnavailableException);
    });

    it('refuses a malformed id as not-found, never reaching the database', async () => {
      await expect(
        service.findOneForTenant(TENANT_ID, 'not-a-uuid'),
      ).rejects.toBeInstanceOf(NotFoundException);
    });
  });

  describe('revealGovernmentId', () => {
    const staff = () => ({
      ...user(),
      sub: '88888888-8888-8888-8888-888888888888',
      email: 'risk@kalinawbank.ph',
      role: 'risk',
    });

    it('reveals the real, unmasked government ID and audit-logs it, with no ID value in the entry', async () => {
      const result = await service.create(user(), validDto());
      if (!result.ok) throw new Error('expected success');
      const revealed = await service.revealGovernmentId(
        staff(),
        result.applicationId,
      );
      expect(revealed).toBe(
        formatGovernmentId(simulateGovernmentIdNumber(borrowerId)),
      );
      const entries = await auditLog.list(TENANT_ID);
      const entry = entries.find(
        (e) =>
          e.action === 'government_id_revealed' &&
          e.detail.applicationId === result.applicationId,
      );
      expect(entry).toMatchObject({
        actorId: staff().sub,
        actorEmail: 'risk@kalinawbank.ph',
        actorRole: 'risk',
      });
      expect(JSON.stringify(entry?.detail)).not.toContain(
        simulateGovernmentIdNumber(borrowerId),
      );
    });

    it("refuses another tenant's application the same way as a missing one, and audit-logs the refusal", async () => {
      const result = await service.create(user(), validDto());
      if (!result.ok) throw new Error('expected success');
      await expect(
        service.revealGovernmentId(
          { ...staff(), tenantId: 'another-tenant' },
          result.applicationId,
        ),
      ).rejects.toBeInstanceOf(NotFoundException);
      const entries = await auditLog.list('another-tenant');
      const entry = entries.find(
        (e) =>
          e.action === 'government_id_reveal_refused' &&
          e.detail.applicationId === result.applicationId,
      );
      expect(entry).toMatchObject({ actorId: staff().sub });
    });

    it('refuses a malformed id as not-found, never reaching the database', async () => {
      await expect(
        service.revealGovernmentId(staff(), 'not-a-uuid'),
      ).rejects.toBeInstanceOf(NotFoundException);
    });

    it('throws a distinct failure when the application store is unreachable', async () => {
      const brokenApplications = {
        findOne: () => Promise.reject(new Error('connection refused')),
      } as unknown as Repository<ApplicationEntity>;
      const brokenService = new ApplicationsService(
        brokenApplications,
        consents,
        profiles,
        users,
        drafts,
        dataSource,
        tenantConfig,
        auditLog,
        coreBanking,
        documentStorage,
        documentTemplates,
        documentSigning,
      );
      await expect(
        brokenService.revealGovernmentId(
          staff(),
          '11111111-1111-1111-1111-111111111111',
        ),
      ).rejects.toBeInstanceOf(ServiceUnavailableException);
    });
  });

  describe('activity history', () => {
    const OFFICER_ID = '66666666-6666-6666-6666-666666666666';
    const APPROVER_ID = '77777777-7777-7777-7777-777777777777';

    it('shows only submission and consents for a freshly submitted application', async () => {
      const result = await service.create(user(), validDto());
      if (!result.ok) throw new Error('expected success');
      const detail = await service.findOneForTenant(
        TENANT_ID,
        result.applicationId,
      );
      expect(detail.history).toHaveLength(4); // submission + 3 consents
      expect(
        detail.history.find((h) => h.what === 'Application submitted'),
      ).toMatchObject({ who: borrowerId });
      // Newest first: every later event's `at` is >= the next one's.
      for (let i = 0; i < detail.history.length - 1; i++) {
        expect(detail.history[i].at.getTime()).toBeGreaterThanOrEqual(
          detail.history[i + 1].at.getTime(),
        );
      }
    });

    it('shows the pick event only before the case is recommended - recommend() clears the assignment', async () => {
      const result = await service.create(
        user(),
        validDto({ amount: 25_000_000 }), // routes to refer, so it reaches Review
      );
      if (!result.ok) throw new Error('expected success');
      const id = result.applicationId;

      const pickResult = await service.pick(
        { sub: OFFICER_ID, tenantId: TENANT_ID },
        id,
      );
      if (!pickResult.ok) throw new Error('expected pick to succeed');

      const pickedDetail = await service.findOneForTenant(TENANT_ID, id);
      expect(
        pickedDetail.history.find((h) => h.what === 'Picked for review'),
      ).toMatchObject({ who: OFFICER_ID });

      const recResult = await service.recommend(
        { sub: OFFICER_ID, tenantId: TENANT_ID },
        id,
        {
          decision: 'approve',
          tenor: 24,
          reasonCode: OVERRIDE_REASON_CODES[0],
        },
      );
      if (!recResult.ok)
        throw new Error('expected recommend to succeed: ' + recResult.error);

      const recommendedDetail = await service.findOneForTenant(TENANT_ID, id);
      // recommend() clears assigneeId/assignedAt moving the case into the
      // approver's shared pool - the pick event is gone, the named limitation.
      expect(
        recommendedDetail.history.find((h) => h.what === 'Picked for review'),
      ).toBeUndefined();
    });

    it('lists submission, recommendation and decision newest-first for a fully decided application', async () => {
      const result = await service.create(
        user(),
        validDto({ amount: 25_000_000 }), // routes to refer, so it reaches Review
      );
      if (!result.ok) throw new Error('expected success');
      const id = result.applicationId;

      const pickResult = await service.pick(
        { sub: OFFICER_ID, tenantId: TENANT_ID },
        id,
      );
      if (!pickResult.ok) throw new Error('expected pick to succeed');
      const recResult = await service.recommend(
        { sub: OFFICER_ID, tenantId: TENANT_ID },
        id,
        {
          decision: 'approve',
          tenor: 24,
          reasonCode: OVERRIDE_REASON_CODES[0],
        },
      );
      if (!recResult.ok)
        throw new Error('expected recommend to succeed: ' + recResult.error);
      await service.decide({ sub: APPROVER_ID, tenantId: TENANT_ID }, id, {
        decision: 'approve',
      });

      const detail = await service.findOneForTenant(TENANT_ID, id);
      const what = detail.history.map((h) => h.what);
      expect(what).toContain('Application submitted');
      expect(what).toContain('Recommended: approve');
      expect(what).toContain('Approved');
      expect(
        detail.history.find((h) => h.what === 'Recommended: approve'),
      ).toMatchObject({ who: OFFICER_ID });
      expect(detail.history.find((h) => h.what === 'Approved')).toMatchObject({
        who: APPROVER_ID,
      });
      // Decision is the newest event.
      expect(detail.history[0].what).toBe('Approved');
    });

    it('labels a decline correctly', async () => {
      const result = await service.create(
        user(),
        validDto({ amount: 25_000_000 }),
      );
      if (!result.ok) throw new Error('expected success');
      const id = result.applicationId;
      await service.pick({ sub: OFFICER_ID, tenantId: TENANT_ID }, id);
      const recResult = await service.recommend(
        { sub: OFFICER_ID, tenantId: TENANT_ID },
        id,
        {
          decision: 'decline',
          tenor: 24,
          reasonCode: OVERRIDE_REASON_CODES[0],
        },
      );
      if (!recResult.ok)
        throw new Error('expected recommend to succeed: ' + recResult.error);
      await service.decide({ sub: APPROVER_ID, tenantId: TENANT_ID }, id, {
        decision: 'decline',
        reasonCode: DECLINE_REASON_CODES[0],
      });
      const detail = await service.findOneForTenant(TENANT_ID, id);
      expect(detail.history.map((h) => h.what)).toContain('Declined');
      expect(detail.history.map((h) => h.what)).not.toContain('Approved');
    });

    it('shows only the latest recommendation after a return-and-re-recommend cycle, not the superseded one', async () => {
      const result = await service.create(
        user(),
        validDto({ amount: 25_000_000 }),
      );
      if (!result.ok) throw new Error('expected success');
      const id = result.applicationId;
      await service.pick({ sub: OFFICER_ID, tenantId: TENANT_ID }, id);
      const firstRec = await service.recommend(
        { sub: OFFICER_ID, tenantId: TENANT_ID },
        id,
        {
          decision: 'decline',
          tenor: 24,
          reasonCode: OVERRIDE_REASON_CODES[0],
        },
      );
      if (!firstRec.ok)
        throw new Error('expected recommend to succeed: ' + firstRec.error);
      const returned = await service.returnToOfficer(
        { sub: APPROVER_ID, tenantId: TENANT_ID },
        id,
      );
      if (!returned.ok) throw new Error('expected return to succeed');
      const secondRec = await service.recommend(
        { sub: OFFICER_ID, tenantId: TENANT_ID },
        id,
        {
          decision: 'approve',
          tenor: 24,
          reasonCode: OVERRIDE_REASON_CODES[0],
        },
      );
      if (!secondRec.ok)
        throw new Error('expected recommend to succeed: ' + secondRec.error);
      const detail = await service.findOneForTenant(TENANT_ID, id);
      const recommended = detail.history.filter((h) =>
        h.what.startsWith('Recommended'),
      );
      // The superseded "decline" recommendation is gone - named limitation.
      expect(recommended).toHaveLength(1);
      expect(recommended[0].what).toBe('Recommended: approve');
    });

    it('includes a currently-active information request, with no actor (none is stored)', async () => {
      const result = await service.create(
        user(),
        validDto({ amount: 25_000_000 }),
      );
      if (!result.ok) throw new Error('expected success');
      const id = result.applicationId;
      const req = await service.requestInfo(
        { sub: OFFICER_ID, tenantId: TENANT_ID },
        id,
        { items: [INFO_REQUEST_ITEM_IDS[0]], message: 'Please upload.' },
      );
      if (!req.ok) throw new Error('expected requestInfo to succeed');
      const detail = await service.findOneForTenant(TENANT_ID, id);
      expect(
        detail.history.find((h) => h.what.includes('Information')),
      ).toEqual({
        at: detail.history[0].at,
        what: 'Information requested from borrower',
        who: null,
      });
    });

    it('drops the information-request entry once it has been resolved', async () => {
      const result = await service.create(
        user(),
        validDto({ amount: 25_000_000 }),
      );
      if (!result.ok) throw new Error('expected success');
      const id = result.applicationId;
      const req = await service.requestInfo(
        { sub: OFFICER_ID, tenantId: TENANT_ID },
        id,
        { items: [INFO_REQUEST_ITEM_IDS[0]], message: 'Please upload.' },
      );
      if (!req.ok) throw new Error('expected requestInfo to succeed');
      await service.resolveInfo({ sub: OFFICER_ID, tenantId: TENANT_ID }, id);
      const detail = await service.findOneForTenant(TENANT_ID, id);
      expect(
        detail.history.find((h) => h.what.includes('Information')),
      ).toBeUndefined();
    });
  });

  describe('decide', () => {
    const RECOMMENDER_ID = '55555555-5555-5555-5555-555555555555';

    const recommended = (
      over: Partial<ApplicationEntity> = {},
      recOver: Partial<Recommendation> = {},
    ) =>
      applications.save(
        applications.create({
          tenantId: TENANT_ID,
          borrowerId,
          productCode: 'PL',
          amount: 15_000_000,
          tenor: 24,
          income: 6_800_000,
          obligations: 750_000,
          purpose: 'Home improvement',
          stage: 'Approval' as const,
          decision: { outcome: 'refer', grade: 'A' } as never,
          ...over,
          recommendation: {
            by: RECOMMENDER_ID,
            decision: 'approve',
            amount: 15_000_000,
            tenor: 24,
            reasonCode: null,
            overrideLevel: null,
            note: null,
            recommendedAt: new Date().toISOString(),
            ...recOver,
          },
        }),
      );

    it('approves within authority, recording the reviewer and returning the monthly repayment', async () => {
      const app = await recommended();
      const result = await service.decide(user(), app.id, {
        decision: 'approve',
      });
      if (!result.ok || result.stage !== 'Offer') {
        throw new Error('expected an approval');
      }
      expect(result.monthlyPayment).toBeGreaterThan(0);
      const stored = await applications.findOne({ where: { id: app.id } });
      expect(stored?.stage).toBe('Offer');
      expect(stored?.reviewerId).toBe(borrowerId);
    });

    it('refuses to approve above the amount limit, leaving the application in Approval', async () => {
      const app = await recommended(
        {},
        { amount: DEFAULT_APPROVER_AUTHORITY.limit + 1 },
      );
      const result = await service.decide(user(), app.id, {
        decision: 'approve',
      });
      expect(result.ok).toBe(false);
      const stored = await applications.findOne({ where: { id: app.id } });
      expect(stored?.stage).toBe('Approval');
      expect(stored?.reviewerId).toBeNull();
    });

    it('raising the tenant-configured limit immediately allows a previously-refused amount', async () => {
      const app = await recommended(
        {},
        { amount: DEFAULT_APPROVER_AUTHORITY.limit + 1 },
      );
      const refused = await service.decide(user(), app.id, {
        decision: 'approve',
      });
      expect(refused.ok).toBe(false);

      await tenantConfig.set(TENANT_ID, {
        approverAmountLimit: DEFAULT_APPROVER_AUTHORITY.limit + 1,
      });
      const approved = await service.decide(user(), app.id, {
        decision: 'approve',
      });
      expect(approved.ok).toBe(true);
    });

    it('refuses to approve a grade outside the allowed grades', async () => {
      const app = await recommended({
        decision: { outcome: 'refer', grade: 'D' } as never,
      });
      const result = await service.decide(user(), app.id, {
        decision: 'approve',
      });
      expect(result.ok).toBe(false);
      const stored = await applications.findOne({ where: { id: app.id } });
      expect(stored?.stage).toBe('Approval');
    });

    it('refuses to approve a null grade', async () => {
      const app = await recommended({
        decision: { outcome: 'refer', grade: null } as never,
      });
      const result = await service.decide(user(), app.id, {
        decision: 'approve',
      });
      expect(result.ok).toBe(false);
    });

    it('approves exactly at the amount limit (inclusive boundary)', async () => {
      const app = await recommended(
        {},
        { amount: DEFAULT_APPROVER_AUTHORITY.limit },
      );
      const result = await service.decide(user(), app.id, {
        decision: 'approve',
      });
      expect(result.ok).toBe(true);
    });

    it("uses the recommended amount and tenor, not the application's own, for the monthly repayment", async () => {
      const directApproval = await service.decide(
        user(),
        (await recommended()).id,
        { decision: 'approve' },
      );
      const counterApproval = await service.decide(
        user(),
        (
          await recommended(
            { productCode: 'SL' }, // distinct product - avoids the open-application unique index colliding with the first recommended() call above
            { decision: 'counter', amount: 9_000_000, tenor: 12 },
          )
        ).id,
        { decision: 'approve' },
      );
      if (
        !directApproval.ok ||
        directApproval.stage !== 'Offer' ||
        !counterApproval.ok ||
        counterApproval.stage !== 'Offer'
      ) {
        throw new Error('expected both approvals to succeed');
      }
      // ₱150,000/24 months and ₱90,000/12 months must price differently.
      expect(counterApproval.monthlyPayment).not.toBe(
        directApproval.monthlyPayment,
      );
    });

    it('refuses to approve own recommendation (segregation of duties), and audit-logs the blocked attempt', async () => {
      const app = await recommended({}, { by: borrowerId });
      const result = await service.decide(
        { ...user(), email: 'approver@kalinawbank.ph', role: 'approver' },
        app.id,
        { decision: 'approve' },
      );
      expect(result).toEqual({
        ok: false,
        error:
          'You recommended this case. A different approver must decide it.',
      });
      const stored = await applications.findOne({ where: { id: app.id } });
      expect(stored?.stage).toBe('Approval');

      const entries = await auditLog.list(TENANT_ID);
      const blocked = entries.find((e) => e.action === 'self_approval_blocked');
      expect(blocked).toMatchObject({
        actorId: borrowerId,
        actorEmail: 'approver@kalinawbank.ph',
        actorRole: 'approver',
        reason: 'segregation_of_duties',
        detail: { applicationId: app.id },
      });
    });

    it('refuses a second, concurrent decide on the same application', async () => {
      const app = await recommended();
      const [first, second] = await Promise.allSettled([
        service.decide(user(), app.id, { decision: 'approve' }),
        service.decide(user(), app.id, {
          decision: 'decline',
          reasonCode: DECLINE_REASON_CODES[0],
        }),
      ]);
      // Exactly one of the two concurrent requests wins; the other is
      // refused as "not awaiting a decision" (a BadRequestException, the
      // same race-safety shape as create()'s unique-index catch) - never
      // both silently applied.
      const settled = [first, second];
      const won = settled.filter((r) => r.status === 'fulfilled' && r.value.ok);
      const lost = settled.filter(
        (r) =>
          r.status === 'rejected' && r.reason instanceof BadRequestException,
      );
      expect(won).toHaveLength(1);
      expect(lost).toHaveLength(1);
    });

    it('declines with a valid reason code, recording the reviewer and the code', async () => {
      const app = await recommended();
      const reasonCode = DECLINE_REASON_CODES[0];
      const result = await service.decide(user(), app.id, {
        decision: 'decline',
        reasonCode,
      });
      expect(result).toEqual({ ok: true, stage: 'Declined' });
      const stored = await applications.findOne({ where: { id: app.id } });
      expect(stored?.stage).toBe('Declined');
      expect(stored?.reviewerId).toBe(borrowerId);
      expect(stored?.declineReasonCode).toBe(reasonCode);
    });

    it('refuses to decline with a missing reason code', async () => {
      const app = await recommended();
      const result = await service.decide(user(), app.id, {
        decision: 'decline',
      });
      expect(result.ok).toBe(false);
      const stored = await applications.findOne({ where: { id: app.id } });
      expect(stored?.stage).toBe('Approval');
    });

    it('refuses to decline with an invalid reason code', async () => {
      const app = await recommended();
      const result = await service.decide(user(), app.id, {
        decision: 'decline',
        reasonCode: 'Not a real reason',
      });
      expect(result.ok).toBe(false);
    });

    it('refuses to decide an application not in Approval', async () => {
      const app = await applications.save(
        applications.create({
          tenantId: TENANT_ID,
          borrowerId,
          productCode: 'PL',
          amount: 15_000_000,
          tenor: 24,
          income: 6_800_000,
          obligations: 750_000,
          purpose: 'Home improvement',
          stage: 'Review' as const,
          decision: { outcome: 'refer', grade: 'A' } as never,
          recommendation: null,
        }),
      );
      await expect(
        service.decide(user(), app.id, { decision: 'approve' }),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it("refuses to decide another tenant's application, same as a missing one", async () => {
      const app = await recommended();
      await expect(
        service.decide(
          { sub: borrowerId, tenantId: 'another-tenant' },
          app.id,
          { decision: 'approve' },
        ),
      ).rejects.toBeInstanceOf(NotFoundException);
    });

    it('throws a distinct failure when the application store is unreachable', async () => {
      const brokenApplications = {
        findOne: () => Promise.reject(new Error('connection refused')),
      } as unknown as Repository<ApplicationEntity>;
      const brokenService = new ApplicationsService(
        brokenApplications,
        consents,
        profiles,
        users,
        drafts,
        dataSource,
        tenantConfig,
        auditLog,
        coreBanking,
        documentStorage,
        documentTemplates,
        documentSigning,
      );
      await expect(
        brokenService.decide(user(), '11111111-1111-1111-1111-111111111111', {
          decision: 'approve',
        }),
      ).rejects.toBeInstanceOf(ServiceUnavailableException);
    });
  });

  describe('recommend', () => {
    const OFFICER_ID = '66666666-6666-6666-6666-666666666666';
    // income ₱68,000 × 1.9 = ₱129,200, floored to ₱120,000 -> the AI's own
    // recommended amount for every fixture in this block (applied ₱150,000).
    const AI_AMOUNT = 12_000_000;

    const review = (over: Partial<ApplicationEntity> = {}) =>
      applications.save(
        applications.create({
          tenantId: TENANT_ID,
          borrowerId,
          productCode: 'PL',
          amount: 15_000_000,
          tenor: 24,
          income: 6_800_000,
          obligations: 750_000,
          purpose: 'Home improvement',
          stage: 'Review' as const,
          decision: { outcome: 'refer', grade: 'A' } as never,
          assigneeId: OFFICER_ID,
          ...over,
        }),
      );

    it('needs no reason code when approving at the originally applied amount, under the AI cap', async () => {
      // "approve" always normalizes to the application's own originally
      // applied amount/tenor (same as the simulated console's recommend()) -
      // this only coincides with the AI's own capped recommendation when
      // the applied amount was already under that cap, as it is here
      // (₱90,000 applied, ₱120,000 cap).
      const app = await review({ amount: 9_000_000 });
      const result = await service.recommend(
        { sub: OFFICER_ID, tenantId: TENANT_ID },
        app.id,
        { decision: 'approve', amount: 9_000_000, tenor: 24 },
      );
      expect(result).toEqual({
        ok: true,
        stage: 'Approval',
        overrideLevel: null,
      });
      const stored = await applications.findOne({ where: { id: app.id } });
      expect(stored?.stage).toBe('Approval');
      expect(stored?.assigneeId).toBeNull();
      expect(stored?.recommendation).toMatchObject({
        by: OFFICER_ID,
        decision: 'approve',
        amount: 9_000_000,
        tenor: 24,
        reasonCode: null,
        overrideLevel: null,
      });
    });

    it('needs a reason code when approving at the originally applied amount above the AI cap', async () => {
      // ₱150,000 applied, but the AI caps its own recommendation at
      // ₱120,000 - "approve" still normalizes to the original ₱150,000, so
      // this is an override even though the officer picked "approve", not
      // "counter".
      const app = await review();
      const result = await service.recommend(
        { sub: OFFICER_ID, tenantId: TENANT_ID },
        app.id,
        { decision: 'approve', amount: 15_000_000, tenor: 24 },
      );
      expect(result.ok).toBe(false);
    });

    it('refuses a differing recommendation with no reason code', async () => {
      const app = await review();
      const result = await service.recommend(
        { sub: OFFICER_ID, tenantId: TENANT_ID },
        app.id,
        { decision: 'counter', amount: 9_000_000, tenor: 24 },
      );
      expect(result.ok).toBe(false);
      const stored = await applications.findOne({ where: { id: app.id } });
      expect(stored?.stage).toBe('Review');
    });

    it('classifies a gap at or above the ₱50,000 threshold as above', async () => {
      const app = await review();
      const result = await service.recommend(
        { sub: OFFICER_ID, tenantId: TENANT_ID },
        app.id,
        {
          decision: 'counter',
          amount: AI_AMOUNT - OVERRIDE_THRESHOLD,
          tenor: 24,
          reasonCode: OVERRIDE_REASON_CODES[0],
        },
      );
      expect(result).toMatchObject({ ok: true, overrideLevel: 'above' });
    });

    it('classifies a smaller gap as below', async () => {
      const app = await review();
      const result = await service.recommend(
        { sub: OFFICER_ID, tenantId: TENANT_ID },
        app.id,
        {
          decision: 'counter',
          amount: AI_AMOUNT - 2_000_000,
          tenor: 24,
          reasonCode: OVERRIDE_REASON_CODES[0],
        },
      );
      expect(result).toMatchObject({ ok: true, overrideLevel: 'below' });
    });

    it('always classifies a decision flip as above, regardless of amount', async () => {
      const app = await review();
      const result = await service.recommend(
        { sub: OFFICER_ID, tenantId: TENANT_ID },
        app.id,
        {
          decision: 'decline',
          tenor: 24,
          reasonCode: OVERRIDE_REASON_CODES[0],
        },
      );
      expect(result).toMatchObject({ ok: true, overrideLevel: 'above' });
    });

    it('refuses a recommendation from anyone but the owning officer', async () => {
      const app = await review();
      const result = await service.recommend(
        { sub: 'someone-else', tenantId: TENANT_ID },
        app.id,
        { decision: 'approve', amount: AI_AMOUNT, tenor: 24 },
      );
      expect(result.ok).toBe(false);
      const stored = await applications.findOne({ where: { id: app.id } });
      expect(stored?.stage).toBe('Review');
    });

    it('refuses an amount outside the product bounds', async () => {
      const app = await review();
      const result = await service.recommend(
        { sub: OFFICER_ID, tenantId: TENANT_ID },
        app.id,
        { decision: 'counter', amount: 600_000_000, tenor: 24 },
      );
      expect(result.ok).toBe(false);
    });

    it('refuses to recommend an application not in Review', async () => {
      const app = await review({ stage: 'Offer' as const });
      await expect(
        service.recommend({ sub: OFFICER_ID, tenantId: TENANT_ID }, app.id, {
          decision: 'approve',
          amount: AI_AMOUNT,
          tenor: 24,
        }),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('lets exactly one of two concurrent recommendations win', async () => {
      // Applied amount under the AI cap, so "approve" needs no reason code
      // and both concurrent calls reach the actual race at the UPDATE layer.
      const app = await review({ amount: 9_000_000 });
      const won = await countWon([
        service.recommend({ sub: OFFICER_ID, tenantId: TENANT_ID }, app.id, {
          decision: 'approve',
          amount: 9_000_000,
          tenor: 24,
        }),
        service.recommend({ sub: OFFICER_ID, tenantId: TENANT_ID }, app.id, {
          decision: 'approve',
          amount: 9_000_000,
          tenor: 24,
        }),
      ]);
      expect(won).toBe(1);
    });

    it('throws a distinct failure when the application store is unreachable', async () => {
      const brokenApplications = {
        findOne: () => Promise.reject(new Error('connection refused')),
      } as unknown as Repository<ApplicationEntity>;
      const brokenService = new ApplicationsService(
        brokenApplications,
        consents,
        profiles,
        users,
        drafts,
        dataSource,
        tenantConfig,
        auditLog,
        coreBanking,
        documentStorage,
        documentTemplates,
        documentSigning,
      );
      await expect(
        brokenService.recommend(
          { sub: OFFICER_ID, tenantId: TENANT_ID },
          '11111111-1111-1111-1111-111111111111',
          { decision: 'approve', amount: AI_AMOUNT, tenor: 24 },
        ),
      ).rejects.toBeInstanceOf(ServiceUnavailableException);
    });
  });

  describe('returnToOfficer', () => {
    const RECOMMENDER_ID = '55555555-5555-5555-5555-555555555555';

    const inApproval = (over: Partial<ApplicationEntity> = {}) =>
      applications.save(
        applications.create({
          tenantId: TENANT_ID,
          borrowerId,
          productCode: 'PL',
          amount: 15_000_000,
          tenor: 24,
          income: 6_800_000,
          obligations: 750_000,
          purpose: 'Home improvement',
          stage: 'Approval' as const,
          decision: { outcome: 'refer', grade: 'A' } as never,
          recommendation: {
            by: RECOMMENDER_ID,
            decision: 'approve',
            amount: 15_000_000,
            tenor: 24,
            reasonCode: null,
            overrideLevel: null,
            note: null,
            recommendedAt: new Date().toISOString(),
          },
          ...over,
        }),
      );

    it('returns the application to Review, reassigned to the recommending officer', async () => {
      const app = await inApproval();
      const result = await service.returnToOfficer(user(), app.id);
      expect(result).toEqual({ ok: true });
      const stored = await applications.findOne({ where: { id: app.id } });
      expect(stored?.stage).toBe('Review');
      expect(stored?.assigneeId).toBe(RECOMMENDER_ID);
      expect(stored?.recommendation).toBeNull();
    });

    it('refuses to return an application not in Approval', async () => {
      const app = await applications.save(
        applications.create({
          tenantId: TENANT_ID,
          borrowerId,
          productCode: 'PL',
          amount: 15_000_000,
          tenor: 24,
          income: 6_800_000,
          obligations: 750_000,
          purpose: 'Home improvement',
          stage: 'Review' as const,
          decision: { outcome: 'refer', grade: 'A' } as never,
          recommendation: null,
        }),
      );
      await expect(
        service.returnToOfficer(user(), app.id),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it("refuses to return another tenant's application, same as a missing one", async () => {
      const app = await inApproval();
      await expect(
        service.returnToOfficer(
          { sub: borrowerId, tenantId: 'another-tenant' },
          app.id,
        ),
      ).rejects.toBeInstanceOf(NotFoundException);
    });
  });

  describe('approvalsSummary', () => {
    const RECOMMENDER_ID = '55555555-5555-5555-5555-555555555555';
    const HOUR_MS = 60 * 60 * 1000;
    const DAY_MS = 24 * HOUR_MS;

    const decidedApp = (
      decidedAt: Date,
      recommendedAt: Date,
      overrideLevel: 'above' | 'below' | null = null,
      over: Partial<ApplicationEntity> = {},
    ) =>
      applications.save(
        applications.create({
          tenantId: TENANT_ID,
          borrowerId,
          productCode: 'PL',
          amount: 15_000_000,
          tenor: 24,
          income: 6_800_000,
          obligations: 750_000,
          purpose: 'Home improvement',
          // Terminal (not an OPEN_STAGES member) so several of these for the
          // same borrower+product never collide with the duplicate-open-
          // application unique index - approvalsSummary only cares about
          // decidedAt/recommendation, never the final stage value.
          stage: 'Declined' as const,
          decision: { outcome: 'refer', grade: 'A' } as never,
          decidedAt,
          reviewerId: RECOMMENDER_ID,
          recommendation: {
            by: RECOMMENDER_ID,
            decision: 'approve',
            amount: 15_000_000,
            tenor: 24,
            reasonCode: overrideLevel ? 'reason' : null,
            overrideLevel,
            note: null,
            recommendedAt: recommendedAt.toISOString(),
          },
          ...over,
        }),
      );

    it('returns zeros and a null median for a tenant with no activity', async () => {
      const result = await service.approvalsSummary(user());
      expect(result).toEqual({
        waitingOnMe: 0,
        decidedToday: 0,
        overridesThisWeek: 0,
        medianMinutesToDecide: null,
      });
    });

    it('counts applications currently waiting in Approval stage', async () => {
      await applications.save(
        applications.create({
          tenantId: TENANT_ID,
          borrowerId,
          productCode: 'PL',
          amount: 15_000_000,
          tenor: 24,
          income: 6_800_000,
          obligations: 750_000,
          purpose: 'Home improvement',
          stage: 'Approval' as const,
          decision: { outcome: 'refer', grade: 'A' } as never,
          recommendation: null,
        }),
      );
      const result = await service.approvalsSummary(user());
      expect(result.waitingOnMe).toBe(1);
    });

    it('counts only applications decided today, overrides this week, and computes the median decision time', async () => {
      const now = new Date();
      // Decided today, 30 minutes after recommendation, no override.
      await decidedApp(now, new Date(now.getTime() - 30 * 60 * 1000));
      // Decided today, 90 minutes after recommendation, an override.
      await decidedApp(now, new Date(now.getTime() - 90 * 60 * 1000), 'above', {
        productCode: 'SL',
      });
      // Decided 3 days ago (still this week), not today.
      await decidedApp(
        new Date(now.getTime() - 3 * DAY_MS),
        new Date(now.getTime() - 3 * DAY_MS - 60 * 60 * 1000),
        null,
        { productCode: 'PL', amount: 16_000_000 },
      );
      // Decided 10 days ago - outside the 7-day window entirely.
      await decidedApp(
        new Date(now.getTime() - 10 * DAY_MS),
        new Date(now.getTime() - 10 * DAY_MS - 60 * 60 * 1000),
        'below',
        { productCode: 'SL', amount: 9_000_000 },
      );

      const result = await service.approvalsSummary(user());
      expect(result.decidedToday).toBe(2);
      expect(result.overridesThisWeek).toBe(1);
      // Three decisions within the 7-day window: 30, 90, and 60 minutes - median is 60.
      expect(result.medianMinutesToDecide).toBe(60);
    });

    it("never counts another tenant's applications", async () => {
      await applications.save(
        applications.create({
          tenantId: 'another-tenant',
          borrowerId,
          productCode: 'PL',
          amount: 15_000_000,
          tenor: 24,
          income: 6_800_000,
          obligations: 750_000,
          purpose: 'Home improvement',
          stage: 'Approval' as const,
          decision: { outcome: 'refer', grade: 'A' } as never,
          recommendation: null,
        }),
      );
      const result = await service.approvalsSummary(user());
      expect(result.waitingOnMe).toBe(0);
    });

    it('throws a distinct failure when the application store is unreachable', async () => {
      const brokenApplications = {
        count: () => Promise.reject(new Error('connection refused')),
      } as unknown as Repository<ApplicationEntity>;
      const brokenService = new ApplicationsService(
        brokenApplications,
        consents,
        profiles,
        users,
        drafts,
        dataSource,
        tenantConfig,
        auditLog,
        coreBanking,
        documentStorage,
        documentTemplates,
        documentSigning,
      );
      await expect(
        brokenService.approvalsSummary(user()),
      ).rejects.toBeInstanceOf(ServiceUnavailableException);
    });
  });

  describe('previewApproval', () => {
    const RECOMMENDER_ID = '55555555-5555-5555-5555-555555555555';

    const recommended = (
      over: Partial<ApplicationEntity> = {},
      recOver: Partial<Recommendation> = {},
    ) =>
      applications.save(
        applications.create({
          tenantId: TENANT_ID,
          borrowerId,
          productCode: 'PL',
          amount: 15_000_000,
          tenor: 24,
          income: 6_800_000,
          obligations: 750_000,
          purpose: 'Home improvement',
          stage: 'Approval' as const,
          decision: { outcome: 'refer', grade: 'A' } as never,
          ...over,
          recommendation: {
            by: RECOMMENDER_ID,
            decision: 'approve',
            amount: 15_000_000,
            tenor: 24,
            reasonCode: null,
            overrideLevel: null,
            note: null,
            recommendedAt: new Date().toISOString(),
            ...recOver,
          },
        }),
      );

    it('writes nothing - the application stays in Approval, undecided', async () => {
      const app = await recommended();
      const preview = await service.previewApproval(user(), app.id);
      if (!preview.ok) throw new Error('expected a preview');
      expect(preview.monthlyPayment).toBeGreaterThan(0);
      const stored = await applications.findOne({ where: { id: app.id } });
      expect(stored?.stage).toBe('Approval');
      expect(stored?.decidedAt).toBeNull();
    });

    it('previews exactly the monthly repayment decide() itself produces on approval', async () => {
      const app = await recommended();
      const preview = await service.previewApproval(user(), app.id);
      if (!preview.ok) throw new Error('expected a preview');
      const decideResult = await service.decide(user(), app.id, {
        decision: 'approve',
      });
      if (!decideResult.ok || decideResult.stage !== 'Offer') {
        throw new Error('expected an approval');
      }
      expect(decideResult.monthlyPayment).toBe(preview.monthlyPayment);
    });

    it('refuses to preview own recommendation (segregation of duties), the same rule decide() itself enforces', async () => {
      const app = await recommended({}, { by: borrowerId });
      const preview = await service.previewApproval(user(), app.id);
      expect(preview).toEqual({
        ok: false,
        error:
          'You recommended this case. A different approver must decide it.',
      });
    });

    it('refuses to preview an application not in Approval', async () => {
      const app = await applications.save(
        applications.create({
          tenantId: TENANT_ID,
          borrowerId,
          productCode: 'PL',
          amount: 15_000_000,
          tenor: 24,
          income: 6_800_000,
          obligations: 750_000,
          purpose: 'Home improvement',
          stage: 'Review' as const,
          decision: { outcome: 'refer', grade: 'A' } as never,
          recommendation: null,
        }),
      );
      await expect(
        service.previewApproval(user(), app.id),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('refuses to preview an Approval-stage application with no recommendation', async () => {
      const app = await applications.save(
        applications.create({
          tenantId: TENANT_ID,
          borrowerId,
          productCode: 'PL',
          amount: 15_000_000,
          tenor: 24,
          income: 6_800_000,
          obligations: 750_000,
          purpose: 'Home improvement',
          stage: 'Approval' as const,
          decision: { outcome: 'refer', grade: 'A' } as never,
          recommendation: null,
        }),
      );
      await expect(
        service.previewApproval(user(), app.id),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it("refuses to preview another tenant's application, same as a missing one", async () => {
      const app = await recommended();
      await expect(
        service.previewApproval(
          { sub: borrowerId, tenantId: 'another-tenant' },
          app.id,
        ),
      ).rejects.toBeInstanceOf(NotFoundException);
    });

    it('throws a distinct failure when the application store is unreachable', async () => {
      const brokenApplications = {
        findOne: () => Promise.reject(new Error('connection refused')),
      } as unknown as Repository<ApplicationEntity>;
      const brokenService = new ApplicationsService(
        brokenApplications,
        consents,
        profiles,
        users,
        drafts,
        dataSource,
        tenantConfig,
        auditLog,
        coreBanking,
        documentStorage,
        documentTemplates,
        documentSigning,
      );
      await expect(
        brokenService.previewApproval(
          user(),
          '11111111-1111-1111-1111-111111111111',
        ),
      ).rejects.toBeInstanceOf(ServiceUnavailableException);
    });
  });

  describe('disclosureForBorrower', () => {
    const RECOMMENDER_ID = '55555555-5555-5555-5555-555555555555';

    const inOffer = (
      over: Partial<ApplicationEntity> = {},
      recOver: Partial<Recommendation> = {},
    ) =>
      applications.save(
        applications.create({
          tenantId: TENANT_ID,
          borrowerId,
          productCode: 'PL',
          amount: 15_000_000,
          tenor: 24,
          income: 6_800_000,
          obligations: 750_000,
          purpose: 'Home improvement',
          stage: 'Offer' as const,
          decision: { outcome: 'refer', grade: 'A' } as never,
          ...over,
          recommendation: {
            by: RECOMMENDER_ID,
            decision: 'approve',
            amount: 15_000_000,
            tenor: 24,
            reasonCode: null,
            overrideLevel: null,
            note: null,
            recommendedAt: new Date().toISOString(),
            ...recOver,
          },
        }),
      );

    it('computes the disclosure the same way @aim-ready/core itself would, writing nothing', async () => {
      const app = await inOffer();
      const result = await service.disclosureForBorrower(user(), app.id);
      expect(result).toEqual(
        disclosure({
          principal: 15_000_000,
          months: 24,
          monthlyAddOnRatePct: GRADE_RATE.A,
          feeRate: PRODUCTS.PL.feeRate,
        }),
      );
      const stored = await applications.findOne({ where: { id: app.id } });
      expect(stored?.stage).toBe('Offer');
    });

    it("uses the approved (recommendation) amount and tenor, not the application's original request, after a counter-offer", async () => {
      const app = await inOffer(
        { amount: 15_000_000, tenor: 24 },
        { amount: 9_000_000, tenor: 12, decision: 'counter' },
      );
      const result = await service.disclosureForBorrower(user(), app.id);
      expect(result).toEqual(
        disclosure({
          principal: 9_000_000,
          months: 12,
          monthlyAddOnRatePct: GRADE_RATE.A,
          feeRate: PRODUCTS.PL.feeRate,
        }),
      );
      expect(result.principal).not.toBe(15_000_000);
    });

    it('refuses an application not yet in Offer', async () => {
      const app = await applications.save(
        applications.create({
          tenantId: TENANT_ID,
          borrowerId,
          productCode: 'PL',
          amount: 15_000_000,
          tenor: 24,
          income: 6_800_000,
          obligations: 750_000,
          purpose: 'Home improvement',
          stage: 'Approval' as const,
          decision: { outcome: 'refer', grade: 'A' } as never,
          recommendation: null,
        }),
      );
      await expect(
        service.disclosureForBorrower(user(), app.id),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('falls back to the application’s own requested amount/tenor for a straight-through auto-approve (no recommendation)', async () => {
      const app = await applications.save(
        applications.create({
          tenantId: TENANT_ID,
          borrowerId,
          productCode: 'PL',
          amount: 15_000_000,
          tenor: 24,
          income: 6_800_000,
          obligations: 750_000,
          purpose: 'Home improvement',
          stage: 'Offer' as const,
          decision: { outcome: 'approve', grade: 'A' } as never,
          recommendation: null,
        }),
      );
      const result = await service.disclosureForBorrower(user(), app.id);
      expect(result.principal).toBe(15_000_000);
      expect(result.months).toBe(24);
    });

    it('still refuses an Offer-stage application with no recommendation and no grade', async () => {
      const app = await applications.save(
        applications.create({
          tenantId: TENANT_ID,
          borrowerId,
          productCode: 'PL',
          amount: 15_000_000,
          tenor: 24,
          income: 6_800_000,
          obligations: 750_000,
          purpose: 'Home improvement',
          stage: 'Offer' as const,
          decision: { outcome: 'refer', grade: null } as never,
          recommendation: null,
        }),
      );
      await expect(
        service.disclosureForBorrower(user(), app.id),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('refuses an Offer-stage application with a recommendation but no grade', async () => {
      const app = await inOffer({
        decision: { outcome: 'refer', grade: null } as never,
      });
      await expect(
        service.disclosureForBorrower(user(), app.id),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it("refuses another borrower's application, same tenant, same as a missing one", async () => {
      const other = await users.save(
        users.create({
          tenantId: TENANT_ID,
          email: 'disclosure-test-other@email.com',
          passwordHash: 'unused-in-this-test',
          appScope: 'borrower',
          role: 'borrower',
          name: 'Other Borrower',
        }),
      );
      const app = await inOffer({ borrowerId: other.id });
      await expect(
        service.disclosureForBorrower(user(), app.id),
      ).rejects.toBeInstanceOf(NotFoundException);
      await consents.query('DELETE FROM consents WHERE application_id = $1', [
        app.id,
      ]);
      await applications.query('DELETE FROM applications WHERE id = $1', [
        app.id,
      ]);
      await users.query('DELETE FROM users WHERE id = $1', [other.id]);
    });

    it("refuses another tenant's application, same as a missing one", async () => {
      const app = await inOffer();
      await expect(
        service.disclosureForBorrower(
          { sub: borrowerId, tenantId: 'another-tenant' },
          app.id,
        ),
      ).rejects.toBeInstanceOf(NotFoundException);
    });

    it('throws a distinct failure when the application store is unreachable', async () => {
      const brokenApplications = {
        findOne: () => Promise.reject(new Error('connection refused')),
      } as unknown as Repository<ApplicationEntity>;
      const brokenService = new ApplicationsService(
        brokenApplications,
        consents,
        profiles,
        users,
        drafts,
        dataSource,
        tenantConfig,
        auditLog,
        coreBanking,
        documentStorage,
        documentTemplates,
        documentSigning,
      );
      await expect(
        brokenService.disclosureForBorrower(
          user(),
          '11111111-1111-1111-1111-111111111111',
        ),
      ).rejects.toBeInstanceOf(ServiceUnavailableException);
    });
  });

  describe('acceptOffer', () => {
    it('accepts the offer, generating the closing-document checklist and advancing to Documentation', async () => {
      const result = await service.create(user(), validDto());
      if (!result.ok) throw new Error('expected success');
      expect(result.decision.outcome).toBe('approve');

      const res = await service.acceptOffer(user(), result.applicationId, {
        acknowledged: true,
      });
      expect(res.ok).toBe(true);
      if (!res.ok) throw new Error('expected success');
      expect(res.checklist).toEqual([
        {
          itemId: 'gov-id',
          label: 'Government ID',
          status: 'Missing',
          downloadable: false,
          remindedAt: null,
        },
        {
          itemId: 'income-proof',
          label: 'Payslip',
          status: 'Missing',
          downloadable: false,
          remindedAt: null,
        },
        {
          itemId: 'disclosure-statement',
          label: 'Disclosure statement',
          status: 'Acknowledged',
          downloadable: true,
          remindedAt: null,
        },
        {
          itemId: 'loan-agreement',
          label: 'Loan agreement',
          status: 'Sent for signature',
          downloadable: true,
          remindedAt: null,
        },
        {
          itemId: 'promissory-note',
          label: 'Promissory note',
          status: 'Sent for signature',
          downloadable: true,
          remindedAt: null,
        },
      ]);

      const stored = await applications.findOne({
        where: { id: result.applicationId },
      });
      expect(stored?.stage).toBe('Documentation');
      expect(stored?.stageEnteredAt).toBeInstanceOf(Date);
    });

    it('refuses when the disclosure statement is not acknowledged, leaving the stage unchanged', async () => {
      const result = await service.create(user(), validDto());
      if (!result.ok) throw new Error('expected success');
      const res = await service.acceptOffer(user(), result.applicationId, {
        acknowledged: false,
      });
      expect(res).toEqual({
        ok: false,
        error: 'Acknowledge the disclosure statement first.',
      });
      const stored = await applications.findOne({
        where: { id: result.applicationId },
      });
      expect(stored?.stage).toBe('Offer');
    });

    it('refuses an application not currently in Offer', async () => {
      const result = await service.create(user(), validDto());
      if (!result.ok) throw new Error('expected success');
      await applications.update(
        { id: result.applicationId },
        { stage: 'Approval' },
      );
      const res = await service.acceptOffer(user(), result.applicationId, {
        acknowledged: true,
      });
      expect(res).toEqual({ ok: false, error: 'No offer right now.' });
    });

    it("refuses another tenant's application the same way as a missing one", async () => {
      const result = await service.create(user(), validDto());
      if (!result.ok) throw new Error('expected success');
      await expect(
        service.acceptOffer(
          { sub: borrowerId, tenantId: 'another-tenant' },
          result.applicationId,
          { acknowledged: true },
        ),
      ).rejects.toBeInstanceOf(NotFoundException);
    });

    it("refuses another borrower's application, same tenant, the same way as a missing one", async () => {
      const other = await users.save(
        users.create({
          tenantId: TENANT_ID,
          email: 'accept-offer-test-other@email.com',
          passwordHash: 'unused-in-this-test',
          appScope: 'borrower',
          role: 'borrower',
          name: 'Other Borrower',
        }),
      );
      const result = await service.create(user(), validDto());
      if (!result.ok) throw new Error('expected success');
      await expect(
        service.acceptOffer(
          { sub: other.id, tenantId: TENANT_ID },
          result.applicationId,
          {
            acknowledged: true,
          },
        ),
      ).rejects.toBeInstanceOf(NotFoundException);
      await users.query('DELETE FROM users WHERE id = $1', [other.id]);
    });

    it('rejects a write based on a stale stage/documents read (concurrency guard)', async () => {
      // Same reproduction shape as `uploadDocument()`'s own concurrency-guard
      // test: a writer holding a snapshot read from BEFORE another write
      // committed, attempting to write after it, using the exact guarded-
      // update shape `writeDocumentsAndStage()` itself uses. Proves `Offer`
      // being an `OPEN_STAGES` member (still open to intake uploads) can't
      // let an officer's concurrent intake-document write silently clobber
      // (or be clobbered by) this one.
      const result = await service.create(user(), validDto());
      if (!result.ok) throw new Error('expected success');
      const appId = result.applicationId;

      const staleSnapshot =
        (await applications.findOne({ where: { id: appId } }))?.documents ??
        null;

      const firstAccept = await service.acceptOffer(user(), appId, {
        acknowledged: true,
      });
      expect(firstAccept.ok).toBe(true);

      const staleWriteQb = applications
        .createQueryBuilder()
        .update(ApplicationEntity)
        .set({
          documents: [
            {
              itemId: 'gov-id',
              label: 'Government ID',
              status: 'Received',
              fileName: 'id.pdf',
              sizeBytes: 1_000_000,
              mimeType: 'application/pdf',
              uploadedAt: new Date().toISOString(),
              verifiedAt: null,
            },
          ],
          stage: 'Documentation',
          stageEnteredAt: new Date(),
        })
        .where('id = :id AND stage = :fromStage', {
          id: appId,
          fromStage: 'Offer',
        });
      if (staleSnapshot === null) {
        staleWriteQb.andWhere('documents IS NULL');
      } else {
        staleWriteQb.andWhere('documents = CAST(:prev AS jsonb)', {
          prev: JSON.stringify(staleSnapshot),
        });
      }
      const staleResult = await staleWriteQb.execute();
      expect(staleResult.affected).toBe(0);

      // The first accept's write is intact - never silently overwritten.
      const stored = await applications.findOne({ where: { id: appId } });
      expect(
        stored?.documents?.find((d) => d.itemId === 'loan-agreement')?.status,
      ).toBe('Sent for signature');
    });

    it('throws a distinct failure when the application store is unreachable', async () => {
      const brokenApplications = {
        findOne: () => Promise.reject(new Error('connection refused')),
      } as unknown as Repository<ApplicationEntity>;
      const brokenService = new ApplicationsService(
        brokenApplications,
        consents,
        profiles,
        users,
        drafts,
        dataSource,
        tenantConfig,
        auditLog,
        coreBanking,
        documentStorage,
        documentTemplates,
        documentSigning,
      );
      await expect(
        brokenService.acceptOffer(
          user(),
          '11111111-1111-1111-1111-111111111111',
          { acknowledged: true },
        ),
      ).rejects.toBeInstanceOf(ServiceUnavailableException);
    });
  });

  describe('signClosingDocuments', () => {
    const inDocumentation = async () => {
      const result = await service.create(user(), validDto());
      if (!result.ok) throw new Error('expected success');
      const accepted = await service.acceptOffer(user(), result.applicationId, {
        acknowledged: true,
      });
      if (!accepted.ok) throw new Error('expected success');
      return result.applicationId;
    };

    it('signs every pending closing document at once and advances to Booking', async () => {
      const appId = await inDocumentation();
      const res = await service.signClosingDocuments(user(), appId, {
        typedName: 'test borrower',
        agree: true,
      });
      expect(res.ok).toBe(true);
      if (!res.ok) throw new Error('expected success');
      expect(res.stage).toBe('Booking');
      expect(res.checklist).toEqual(
        expect.arrayContaining([
          {
            itemId: 'disclosure-statement',
            label: 'Disclosure statement',
            status: 'Acknowledged',
            downloadable: true,
            remindedAt: null,
          },
          {
            itemId: 'loan-agreement',
            label: 'Loan agreement',
            status: 'Signed',
            downloadable: true,
            remindedAt: null,
          },
          {
            itemId: 'promissory-note',
            label: 'Promissory note',
            status: 'Signed',
            downloadable: true,
            remindedAt: null,
          },
        ]),
      );

      const stored = await applications.findOne({ where: { id: appId } });
      expect(stored?.stage).toBe('Booking');
    });

    it('is tolerant of case and surrounding whitespace in the typed name', async () => {
      const appId = await inDocumentation();
      const res = await service.signClosingDocuments(user(), appId, {
        typedName: '  TEST BORROWER  ',
        agree: true,
      });
      expect(res.ok).toBe(true);
    });

    it('refuses a typed name that does not match the borrower, naming the real one', async () => {
      const appId = await inDocumentation();
      const res = await service.signClosingDocuments(user(), appId, {
        typedName: 'Someone Else',
        agree: true,
      });
      expect(res).toEqual({
        ok: false,
        error:
          'Type your name exactly as it appears on your account: Test Borrower.',
      });
      const stored = await applications.findOne({ where: { id: appId } });
      expect(stored?.stage).toBe('Documentation');
    });

    it('refuses when the agreement checkbox is not ticked', async () => {
      const appId = await inDocumentation();
      const res = await service.signClosingDocuments(user(), appId, {
        typedName: 'Test Borrower',
        agree: false,
      });
      expect(res).toEqual({
        ok: false,
        error: 'Tick the box to agree to sign electronically.',
      });
    });

    it('refuses when there is nothing pending to sign', async () => {
      const result = await service.create(user(), validDto());
      if (!result.ok) throw new Error('expected success');
      const res = await service.signClosingDocuments(
        user(),
        result.applicationId,
        {
          typedName: 'Test Borrower',
          agree: true,
        },
      );
      expect(res).toEqual({ ok: false, error: 'Nothing to sign.' });
    });

    it("refuses another tenant's application the same way as a missing one", async () => {
      const appId = await inDocumentation();
      await expect(
        service.signClosingDocuments(
          { sub: borrowerId, tenantId: 'another-tenant' },
          appId,
          { typedName: 'Test Borrower', agree: true },
        ),
      ).rejects.toBeInstanceOf(NotFoundException);
    });

    it("refuses another borrower's application, same tenant, the same way as a missing one", async () => {
      const other = await users.save(
        users.create({
          tenantId: TENANT_ID,
          email: 'sign-documents-test-other@email.com',
          passwordHash: 'unused-in-this-test',
          appScope: 'borrower',
          role: 'borrower',
          name: 'Other Borrower',
        }),
      );
      const appId = await inDocumentation();
      await expect(
        service.signClosingDocuments(
          { sub: other.id, tenantId: TENANT_ID },
          appId,
          {
            typedName: 'Test Borrower',
            agree: true,
          },
        ),
      ).rejects.toBeInstanceOf(NotFoundException);
      await users.query('DELETE FROM users WHERE id = $1', [other.id]);
    });

    it('rejects a write based on a stale stage/documents read (concurrency guard)', async () => {
      const appId = await inDocumentation();
      const staleSnapshot =
        (await applications.findOne({ where: { id: appId } }))?.documents ??
        null;

      const firstSign = await service.signClosingDocuments(user(), appId, {
        typedName: 'Test Borrower',
        agree: true,
      });
      expect(firstSign.ok).toBe(true);

      const staleWriteQb = applications
        .createQueryBuilder()
        .update(ApplicationEntity)
        .set({
          documents: staleSnapshot ?? [],
          stage: 'Booking',
          stageEnteredAt: new Date(),
        })
        .where('id = :id AND stage = :fromStage', {
          id: appId,
          fromStage: 'Documentation',
        });
      if (staleSnapshot === null) {
        staleWriteQb.andWhere('documents IS NULL');
      } else {
        staleWriteQb.andWhere('documents = CAST(:prev AS jsonb)', {
          prev: JSON.stringify(staleSnapshot),
        });
      }
      const staleResult = await staleWriteQb.execute();
      expect(staleResult.affected).toBe(0);

      const stored = await applications.findOne({ where: { id: appId } });
      expect(
        stored?.documents?.find((d) => d.itemId === 'loan-agreement')?.status,
      ).toBe('Signed');
    });

    it('throws a distinct failure when the application store is unreachable', async () => {
      const brokenApplications = {
        findOne: () => Promise.reject(new Error('connection refused')),
      } as unknown as Repository<ApplicationEntity>;
      const brokenService = new ApplicationsService(
        brokenApplications,
        consents,
        profiles,
        users,
        drafts,
        dataSource,
        tenantConfig,
        auditLog,
        coreBanking,
        documentStorage,
        documentTemplates,
        documentSigning,
      );
      await expect(
        brokenService.signClosingDocuments(
          user(),
          '11111111-1111-1111-1111-111111111111',
          { typedName: 'Test Borrower', agree: true },
        ),
      ).rejects.toBeInstanceOf(ServiceUnavailableException);
    });
  });

  describe('submitBooking', () => {
    const inDocumentation = async () => {
      const result = await service.create(user(), validDto());
      if (!result.ok) throw new Error('expected success');
      const accepted = await service.acceptOffer(user(), result.applicationId, {
        acknowledged: true,
      });
      if (!accepted.ok) throw new Error('expected success');
      return result.applicationId;
    };

    const inBooking = async () => {
      const appId = await inDocumentation();
      const signed = await service.signClosingDocuments(user(), appId, {
        typedName: 'Test Borrower',
        agree: true,
      });
      if (!signed.ok) throw new Error('expected success');
      return appId;
    };

    const ops = () => ({
      ...user(),
      sub: '66666666-6666-6666-6666-666666666666',
      email: 'ops@kalinawbank.ph',
      role: 'ops',
    });

    it('submits a Booking-stage application, advancing to Pending checker', async () => {
      const appId = await inBooking();
      const res = await service.submitBooking(ops(), appId, {
        idempotencyKey: 'bk-1',
      });
      expect(res).toEqual({ ok: true, stage: 'Pending checker' });
      const stored = await applications.findOne({ where: { id: appId } });
      expect(stored?.stage).toBe('Pending checker');
      expect(stored?.booking).toMatchObject({
        idempotencyKey: 'bk-1',
        submittedBy: ops().sub,
        lastFailureReason: null,
      });
    });

    it('refuses an application not in Booking stage', async () => {
      const appId = await inDocumentation();
      const res = await service.submitBooking(ops(), appId, {
        idempotencyKey: 'bk-2',
      });
      expect(res).toEqual({
        ok: false,
        error: 'Application is not ready for booking.',
      });
      const stored = await applications.findOne({ where: { id: appId } });
      expect(stored?.stage).toBe('Documentation');
    });

    it('resubmission with the same idempotency key is a no-op', async () => {
      const appId = await inBooking();
      await service.submitBooking(ops(), appId, { idempotencyKey: 'bk-3' });
      const res = await service.submitBooking(ops(), appId, {
        idempotencyKey: 'bk-3',
      });
      expect(res).toEqual({ ok: true, stage: 'Pending checker' });
      const stored = await applications.findOne({ where: { id: appId } });
      expect(stored?.booking?.idempotencyKey).toBe('bk-3');
    });

    it('audit-logs a successful submission against the acting user, with no borrower contact detail', async () => {
      const appId = await inBooking();
      await service.submitBooking(ops(), appId, { idempotencyKey: 'bk-4' });
      const entries = await auditLog.list(TENANT_ID);
      const entry = entries.find(
        (e) =>
          e.action === 'booking_submitted' && e.detail.applicationId === appId,
      );
      expect(entry).toMatchObject({
        actorId: ops().sub,
        actorEmail: 'ops@kalinawbank.ph',
        actorRole: 'ops',
      });
      expect(entry?.detail).not.toHaveProperty('borrowerEmail');
    });

    it('submits a Booking-stage application whose borrower registered within the last 12 months', async () => {
      const appId = await inBooking();
      await users.query('UPDATE users SET created_at = $1 WHERE id = $2', [
        new Date(Date.now() - 11 * 30 * 24 * 60 * 60 * 1000),
        borrowerId,
      ]);
      const res = await service.submitBooking(ops(), appId, {
        idempotencyKey: 'bk-kyc-ok',
      });
      expect(res).toEqual({ ok: true, stage: 'Pending checker' });
    });

    it("refuses when the borrower's registration is more than 12 months old", async () => {
      const appId = await inBooking();
      await users.query('UPDATE users SET created_at = $1 WHERE id = $2', [
        new Date(Date.now() - 13 * 30 * 24 * 60 * 60 * 1000),
        borrowerId,
      ]);
      const res = await service.submitBooking(ops(), appId, {
        idempotencyKey: 'bk-kyc-stale',
      });
      expect(res).toEqual({
        ok: false,
        error:
          "Borrower's registration is more than 12 months old; KYC must be revalidated before booking.",
      });
      const stored = await applications.findOne({ where: { id: appId } });
      expect(stored?.stage).toBe('Booking');
    });

    it('refuses when the disbursement account cannot be verified, leaving the stage unchanged', async () => {
      const appId = await inBooking();
      await tenantConfigRepo.update(
        { tenantId: TENANT_ID },
        { coreBankingDown: true },
      );
      const res = await service.submitBooking(ops(), appId, {
        idempotencyKey: 'bk-disb-down',
      });
      expect(res).toEqual({
        ok: false,
        error:
          'Disbursement account could not be verified: Core banking is currently unavailable. Try again later.',
      });
      const stored = await applications.findOne({ where: { id: appId } });
      expect(stored?.stage).toBe('Booking');
      await tenantConfigRepo.update(
        { tenantId: TENANT_ID },
        { coreBankingDown: false },
      );
    });
  });

  describe('bookingChecklist', () => {
    const inDocumentation = async () => {
      const result = await service.create(user(), validDto());
      if (!result.ok) throw new Error('expected success');
      const accepted = await service.acceptOffer(user(), result.applicationId, {
        acknowledged: true,
      });
      if (!accepted.ok) throw new Error('expected success');
      return result.applicationId;
    };

    const inBooking = async () => {
      const appId = await inDocumentation();
      const signed = await service.signClosingDocuments(user(), appId, {
        typedName: 'Test Borrower',
        agree: true,
      });
      if (!signed.ok) throw new Error('expected success');
      return appId;
    };

    it('reports every item passing for a fully-ready Booking-stage application', async () => {
      const appId = await inBooking();
      const res = await service.bookingChecklist(user(), appId);
      if (!res.ok) throw new Error('expected success');
      expect(res.items).toHaveLength(4);
      expect(res.items.every((i) => i.pass)).toBe(true);
      expect(res.items.map((i) => i.label)).toEqual([
        'Approvals complete',
        'Documents signed',
        'KYC valid within 12 months',
        'Disbursement account verified',
      ]);
    });

    it('refuses for a Documentation-stage application - the checklist is only meaningful once Booking stage is reached', async () => {
      const appId = await inDocumentation();
      const res = await service.bookingChecklist(user(), appId);
      expect(res).toEqual({
        ok: false,
        error: 'This application is not at the booking stage.',
      });
    });

    it("fails KYC when the borrower's registration is more than 12 months old", async () => {
      const appId = await inBooking();
      await users.query('UPDATE users SET created_at = $1 WHERE id = $2', [
        new Date(Date.now() - 13 * 30 * 24 * 60 * 60 * 1000),
        borrowerId,
      ]);
      const res = await service.bookingChecklist(user(), appId);
      if (!res.ok) throw new Error('expected success');
      const kyc = res.items.find(
        (i) => i.label === 'KYC valid within 12 months',
      );
      expect(kyc).toMatchObject({ pass: false });
    });

    it('fails disbursement-account verification when core banking is down, without ever submitting the booking', async () => {
      const appId = await inBooking();
      await tenantConfigRepo.update(
        { tenantId: TENANT_ID },
        { coreBankingDown: true },
      );
      const res = await service.bookingChecklist(user(), appId);
      if (!res.ok) throw new Error('expected success');
      const account = res.items.find(
        (i) => i.label === 'Disbursement account verified',
      );
      expect(account).toMatchObject({ pass: false });
      const stored = await applications.findOne({ where: { id: appId } });
      expect(stored?.stage).toBe('Booking');
      await tenantConfigRepo.update(
        { tenantId: TENANT_ID },
        { coreBankingDown: false },
      );
    });

    it('refuses for an application not at the booking stage', async () => {
      const result = await service.create(user(), validDto());
      if (!result.ok) throw new Error('expected success');
      const res = await service.bookingChecklist(user(), result.applicationId);
      expect(res).toEqual({
        ok: false,
        error: 'This application is not at the booking stage.',
      });
    });

    it('is read-only: calling it never changes the application stage', async () => {
      const appId = await inBooking();
      await service.bookingChecklist(user(), appId);
      await service.bookingChecklist(user(), appId);
      const stored = await applications.findOne({ where: { id: appId } });
      expect(stored?.stage).toBe('Booking');
    });

    it('passes Approvals complete for a human-reviewed (not auto-approved) booking, showing the actually-approved amount/tenor', async () => {
      // Regression test: `application.decision.outcome` stays 'refer'
      // forever once a human reviews a case - the checklist must not key
      // off it, or every officer/approver-approved booking (not just
      // straight-through auto-approvals) would show a false "No approved
      // offer".
      const officerId = '88888888-8888-8888-8888-888888888888';
      const approverId = '99999999-9999-9999-9999-999999999999';
      await users.save(
        users.create({
          id: officerId,
          tenantId: TENANT_ID,
          email: 'checklist-officer@kalinaw.test',
          passwordHash: 'x',
          appScope: 'staff',
          role: 'officer',
          name: 'Checklist Officer',
        }),
      );
      await users.save(
        users.create({
          id: approverId,
          tenantId: TENANT_ID,
          email: 'checklist-approver@kalinaw.test',
          passwordHash: 'x',
          appScope: 'staff',
          role: 'approver',
          name: 'Checklist Approver',
        }),
      );

      const result = await service.create(
        user(),
        validDto({ amount: 25_000_000 }), // over the auto-approval limit, so it refers
      );
      if (!result.ok) throw new Error('expected success');
      const appId = result.applicationId;

      const picked = await service.pick(
        { sub: officerId, tenantId: TENANT_ID },
        appId,
      );
      if (!picked.ok) throw new Error('expected pick to succeed');

      // 'counter' at a different amount than originally requested - the
      // real-world path for "approve at the AI's own suggested figure",
      // confirmed live: a plain 'approve' always forces the application's
      // own originally-requested amount/tenor, regardless of what's sent.
      const recommended = await service.recommend(
        { sub: officerId, tenantId: TENANT_ID },
        appId,
        {
          decision: 'counter',
          amount: 12_000_000,
          tenor: 18,
          reasonCode: OVERRIDE_REASON_CODES[0],
        },
      );
      if (!recommended.ok) {
        throw new Error('expected recommend to succeed: ' + recommended.error);
      }

      const decided = await service.decide(
        { sub: approverId, tenantId: TENANT_ID },
        appId,
        { decision: 'approve' },
      );
      if (!decided.ok) throw new Error('expected decide to succeed');

      const accepted = await service.acceptOffer(user(), appId, {
        acknowledged: true,
      });
      if (!accepted.ok) throw new Error('expected accept-offer to succeed');
      const signed = await service.signClosingDocuments(user(), appId, {
        typedName: 'Test Borrower',
        agree: true,
      });
      if (!signed.ok) throw new Error('expected sign-documents to succeed');

      const res = await service.bookingChecklist(user(), appId);
      if (!res.ok) throw new Error('expected success');
      const approvals = res.items.find((i) => i.label === 'Approvals complete');
      expect(approvals).toMatchObject({
        pass: true,
        value: `${formatPeso(12_000_000)} / 18 months`,
      });

      await consents.query('DELETE FROM consents WHERE application_id = $1', [
        appId,
      ]);
      await applications.query('DELETE FROM applications WHERE id = $1', [
        appId,
      ]);
      await users.query('DELETE FROM users WHERE id = $1', [officerId]);
      await users.query('DELETE FROM users WHERE id = $1', [approverId]);
    });
  });

  describe('checkBooking', () => {
    const inDocumentation = async () => {
      const result = await service.create(user(), validDto());
      if (!result.ok) throw new Error('expected success');
      const accepted = await service.acceptOffer(user(), result.applicationId, {
        acknowledged: true,
      });
      if (!accepted.ok) throw new Error('expected success');
      return result.applicationId;
    };

    const ops = () => ({
      ...user(),
      sub: '66666666-6666-6666-6666-666666666666',
      email: 'ops@kalinawbank.ph',
      role: 'ops',
    });
    const opssup = () => ({
      ...user(),
      sub: '77777777-7777-7777-7777-777777777777',
      email: 'opssup@kalinawbank.ph',
      role: 'opssup',
    });

    const inPendingChecker = async (key = 'bk-check-1') => {
      const appId = await inDocumentation();
      const signed = await service.signClosingDocuments(user(), appId, {
        typedName: 'Test Borrower',
        agree: true,
      });
      if (!signed.ok) throw new Error('expected success');
      const submitted = await service.submitBooking(ops(), appId, {
        idempotencyKey: key,
      });
      if (!submitted.ok) throw new Error('expected success');
      return appId;
    };

    afterEach(async () => {
      await tenantConfigRepo.update(
        { tenantId: TENANT_ID },
        { coreBankingDown: false },
      );
    });

    it('a different user checks and approves, creating the loan account and advancing to Disbursed', async () => {
      const appId = await inPendingChecker();
      const res = await service.checkBooking(opssup(), appId);
      expect(res.ok).toBe(true);
      if (!res.ok) throw new Error('expected success');
      expect(res.stage).toBe('Disbursed');
      expect(typeof res.loanNo).toBe('string');

      const stored = await applications.findOne({ where: { id: appId } });
      expect(stored?.stage).toBe('Disbursed');

      const account = await loanAccountRepo.findOne({
        where: { tenantId: TENANT_ID, applicationId: appId },
      });
      expect(account).toMatchObject({
        principal: 15_000_000,
        tenor: 24,
        status: 'Active',
      });
      expect(account?.disbursements).toEqual([
        {
          type: 'borrower_account',
          ref: `SIM-${borrowerId}`,
          label: 'your Kalinaw account',
          amount: 15_000_000,
        },
      ]);
    });

    it('refuses the submitting user checking their own booking', async () => {
      const appId = await inPendingChecker();
      const res = await service.checkBooking(ops(), appId);
      expect(res).toEqual({
        ok: false,
        error: 'You submitted this booking. A different user must check it.',
      });
      const stored = await applications.findOne({ where: { id: appId } });
      expect(stored?.stage).toBe('Pending checker');

      const entries = await auditLog.list(TENANT_ID);
      const blocked = entries.find((e) => e.action === 'self_check_blocked');
      expect(blocked).toMatchObject({
        actorId: ops().sub,
        reason: 'segregation_of_duties',
        detail: { applicationId: appId },
      });
    });

    it('a simulated core-banking failure reverts the application to Booking and records the reason', async () => {
      // Reach Pending checker while core banking is up (submitBooking's own
      // disbursement-account-verification check would otherwise refuse the
      // submission itself), then fail only the checker's account-creation step.
      const appId = await inPendingChecker();
      await tenantConfigRepo.update(
        { tenantId: TENANT_ID },
        { coreBankingDown: true },
      );
      const res = await service.checkBooking(opssup(), appId);
      expect(res.ok).toBe(false);

      const stored = await applications.findOne({ where: { id: appId } });
      expect(stored?.stage).toBe('Booking');
      expect(stored?.booking?.lastFailureReason).toBeTruthy();

      const account = await loanAccountRepo.findOne({
        where: { tenantId: TENANT_ID, applicationId: appId },
      });
      expect(account).toBeNull();

      const entries = await auditLog.list(TENANT_ID);
      const entry = entries.find(
        (e) =>
          e.action === 'booking_check_failed' &&
          (e.detail as { applicationId?: string }).applicationId === appId,
      );
      expect(entry).toMatchObject({ actorId: opssup().sub });
    });

    it('refuses an application that is not Pending checker', async () => {
      const appId = await inDocumentation();
      const res = await service.checkBooking(opssup(), appId);
      expect(res).toEqual({
        ok: false,
        error: 'No booking is awaiting a check.',
      });
    });

    it('throws a distinct failure when the application store is unreachable', async () => {
      const brokenApplications = {
        findOne: () => Promise.reject(new Error('connection refused')),
      } as unknown as Repository<ApplicationEntity>;
      const brokenService = new ApplicationsService(
        brokenApplications,
        consents,
        profiles,
        users,
        drafts,
        dataSource,
        tenantConfig,
        auditLog,
        coreBanking,
        documentStorage,
        documentTemplates,
        documentSigning,
      );
      await expect(
        brokenService.checkBooking(
          opssup(),
          '11111111-1111-1111-1111-111111111111',
        ),
      ).rejects.toBeInstanceOf(ServiceUnavailableException);
    });
  });

  describe('bookingExceptions and bookingReconciliation', () => {
    const inDocumentation = async () => {
      const result = await service.create(user(), validDto());
      if (!result.ok) throw new Error('expected success');
      const accepted = await service.acceptOffer(user(), result.applicationId, {
        acknowledged: true,
      });
      if (!accepted.ok) throw new Error('expected success');
      return result.applicationId;
    };

    const inBooking = async () => {
      const appId = await inDocumentation();
      const signed = await service.signClosingDocuments(user(), appId, {
        typedName: 'Test Borrower',
        agree: true,
      });
      if (!signed.ok) throw new Error('expected success');
      return appId;
    };

    const ops = () => ({
      ...user(),
      sub: '66666666-6666-6666-6666-666666666666',
      email: 'ops@kalinawbank.ph',
      role: 'ops',
    });
    const opssup = () => ({
      ...user(),
      sub: '77777777-7777-7777-7777-777777777777',
      email: 'opssup@kalinawbank.ph',
      role: 'opssup',
    });

    afterEach(async () => {
      await tenantConfigRepo.update(
        { tenantId: TENANT_ID },
        { coreBankingDown: false },
      );
    });

    it('lists a reverted failed booking with its failure reason, idempotency key, and attempt count', async () => {
      // Reach Pending checker while core banking is up (submitBooking's own
      // disbursement-account-verification check would otherwise refuse the
      // submission itself), then fail only the checker's account-creation step.
      const appId = await inBooking();
      await service.submitBooking(ops(), appId, {
        idempotencyKey: 'bk-exc-1',
      });
      await tenantConfigRepo.update(
        { tenantId: TENANT_ID },
        { coreBankingDown: true },
      );
      await service.checkBooking(opssup(), appId);

      const exceptions = await service.bookingExceptions(TENANT_ID);
      const row = exceptions.find((e) => e.applicationId === appId);
      expect(row).toMatchObject({
        idempotencyKey: 'bk-exc-1',
        attempts: 1,
      });
      expect(row?.failureReason).toBeTruthy();
    });

    it('attempt count increases across repeated failures and is preserved across resubmission', async () => {
      const appId = await inBooking();
      await service.submitBooking(ops(), appId, {
        idempotencyKey: 'bk-exc-2a',
      });
      await tenantConfigRepo.update(
        { tenantId: TENANT_ID },
        { coreBankingDown: true },
      );
      await service.checkBooking(opssup(), appId);

      // Resubmitting also goes through submitBooking's own disbursement-
      // account-verification check, so core banking must be back up for the
      // resubmission itself, exactly as it is for the real "fix the outage,
      // then resubmit" operator flow this simulates.
      await tenantConfigRepo.update(
        { tenantId: TENANT_ID },
        { coreBankingDown: false },
      );
      await service.submitBooking(ops(), appId, {
        idempotencyKey: 'bk-exc-2b',
      });
      await tenantConfigRepo.update(
        { tenantId: TENANT_ID },
        { coreBankingDown: true },
      );
      await service.checkBooking(opssup(), appId);

      const stored = await applications.findOne({ where: { id: appId } });
      expect(stored?.booking?.attempts).toBe(2);
      expect(stored?.booking?.idempotencyKey).toBe('bk-exc-2b');
    });

    it('does not list a resolved (disbursed) application', async () => {
      const appId = await inBooking();
      await service.submitBooking(ops(), appId, {
        idempotencyKey: 'bk-exc-resolved',
      });
      const checked = await service.checkBooking(opssup(), appId);
      if (!checked.ok) throw new Error('expected success');

      const exceptions = await service.bookingExceptions(TENANT_ID);
      expect(exceptions.find((e) => e.applicationId === appId)).toBeUndefined();
    });

    it('computes real reconciliation counts, including a duplicate count derived from stored loan accounts', async () => {
      const disbursedId = await inBooking();
      await service.submitBooking(ops(), disbursedId, {
        idempotencyKey: 'bk-rec-1',
      });
      const checked = await service.checkBooking(opssup(), disbursedId);
      if (!checked.ok) throw new Error('expected success');

      const failedId = await inBooking();
      await service.submitBooking(ops(), failedId, {
        idempotencyKey: 'bk-rec-2',
      });
      await tenantConfigRepo.update(
        { tenantId: TENANT_ID },
        { coreBankingDown: true },
      );
      await service.checkBooking(opssup(), failedId);

      const view = await service.bookingReconciliation(TENANT_ID);
      expect(view.bookingsSent).toBeGreaterThanOrEqual(2);
      expect(view.accountsConfirmed).toBeGreaterThanOrEqual(1);
      expect(view.openExceptions).toBeGreaterThanOrEqual(1);
      expect(view.duplicatesDetected).toBe(0);
    });
  });

  describe('loanForBorrower', () => {
    const OTHER_BORROWER_ID = '88888888-8888-8888-8888-888888888888';

    const ops = () => ({
      ...user(),
      sub: '66666666-6666-6666-6666-666666666666',
      email: 'ops@kalinawbank.ph',
      role: 'ops',
    });
    const opssup = () => ({
      ...user(),
      sub: '77777777-7777-7777-7777-777777777777',
      email: 'opssup@kalinawbank.ph',
      role: 'opssup',
    });

    const inDisbursed = async (key = 'bk-loan-1') => {
      const created = await service.create(user(), validDto());
      if (!created.ok) throw new Error('expected success');
      const accepted = await service.acceptOffer(
        user(),
        created.applicationId,
        {
          acknowledged: true,
        },
      );
      if (!accepted.ok) throw new Error('expected success');
      const signed = await service.signClosingDocuments(
        user(),
        created.applicationId,
        { typedName: 'Test Borrower', agree: true },
      );
      if (!signed.ok) throw new Error('expected success');
      const submitted = await service.submitBooking(
        ops(),
        created.applicationId,
        {
          idempotencyKey: key,
        },
      );
      if (!submitted.ok) throw new Error('expected success');
      const checked = await service.checkBooking(
        opssup(),
        created.applicationId,
      );
      if (!checked.ok) throw new Error('expected success');
      return created.applicationId;
    };

    it("returns the loan account, schedule, transactions, and disclosure's release details", async () => {
      const appId = await inDisbursed();
      const result = await service.loanForBorrower(user(), appId);
      expect(result.account).toMatchObject({
        applicationId: appId,
        principal: 15_000_000,
        tenor: 24,
        status: 'Active',
      });
      expect(result.schedule.length).toBe(24);
      expect(result.transactions).toEqual([
        {
          type: 'disbursement',
          amount: 15_000_000,
          at: result.account.disbursedAt,
          to: {
            type: 'borrower_account',
            ref: `SIM-${borrowerId}`,
            label: 'your Kalinaw account',
          },
        },
      ]);
      const expected = disclosure({
        principal: 15_000_000,
        months: 24,
        monthlyAddOnRatePct: GRADE_RATE[result.account.grade],
        feeRate: PRODUCTS.PL.feeRate,
      });
      expect(result.netProceeds).toBe(expected.netProceeds);
      expect(result.effectiveRatePct).toBeCloseTo(expected.effectiveRatePct, 6);
    });

    it('refuses an application not yet Disbursed', async () => {
      const created = await service.create(user(), validDto());
      if (!created.ok) throw new Error('expected success');
      await expect(
        service.loanForBorrower(user(), created.applicationId),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it("refuses another borrower's Disbursed application the same way as a missing one", async () => {
      const appId = await inDisbursed('bk-loan-2');
      await expect(
        service.loanForBorrower(
          { sub: OTHER_BORROWER_ID, tenantId: TENANT_ID },
          appId,
        ),
      ).rejects.toBeInstanceOf(NotFoundException);
    });

    it("refuses a different tenant's Disbursed application the same way as a missing one", async () => {
      const appId = await inDisbursed('bk-loan-3');
      await expect(
        service.loanForBorrower(
          { sub: borrowerId, tenantId: 'another-tenant' },
          appId,
        ),
      ).rejects.toBeInstanceOf(NotFoundException);
    });

    it('throws a distinct failure when the application store is unreachable', async () => {
      const brokenApplications = {
        findOne: () => Promise.reject(new Error('connection refused')),
      } as unknown as Repository<ApplicationEntity>;
      const brokenService = new ApplicationsService(
        brokenApplications,
        consents,
        profiles,
        users,
        drafts,
        dataSource,
        tenantConfig,
        auditLog,
        coreBanking,
        documentStorage,
        documentTemplates,
        documentSigning,
      );
      await expect(
        brokenService.loanForBorrower(
          user(),
          '11111111-1111-1111-1111-111111111111',
        ),
      ).rejects.toBeInstanceOf(ServiceUnavailableException);
    });
  });

  describe('signingQueue', () => {
    it('lists only the closing documents still awaiting a signature, for Documentation-stage applications', async () => {
      const result = await service.create(user(), validDto());
      if (!result.ok) throw new Error('expected success');
      const accepted = await service.acceptOffer(user(), result.applicationId, {
        acknowledged: true,
      });
      if (!accepted.ok) throw new Error('expected success');

      const queue = await service.signingQueue(TENANT_ID);
      const row = queue.find((r) => r.id === result.applicationId);
      expect(row).toBeDefined();
      expect(row!.documents.map((d) => d.itemId).sort()).toEqual([
        'loan-agreement',
        'promissory-note',
      ]);
      expect(
        row!.documents.every((d) => d.status === 'Sent for signature'),
      ).toBe(true);
    });

    it('omits an application with no closing documents awaiting signature', async () => {
      const result = await service.create(user(), validDto());
      if (!result.ok) throw new Error('expected success');
      const queue = await service.signingQueue(TENANT_ID);
      expect(queue.find((r) => r.id === result.applicationId)).toBeUndefined();
    });
  });

  describe('resendSignatureRequest', () => {
    const ops = () => ({
      ...user(),
      sub: '88888888-8888-8888-8888-888888888888',
      email: 'ops@kalinawbank.ph',
      role: 'ops',
    });

    const inDocumentation = async () => {
      const result = await service.create(user(), validDto());
      if (!result.ok) throw new Error('expected success');
      const accepted = await service.acceptOffer(user(), result.applicationId, {
        acknowledged: true,
      });
      if (!accepted.ok) throw new Error('expected success');
      return result.applicationId;
    };

    it('records a real, persisted timestamp for a document still awaiting a signature', async () => {
      const appId = await inDocumentation();
      const res = await service.resendSignatureRequest(
        ops(),
        appId,
        'loan-agreement',
      );
      expect(res.ok).toBe(true);
      if (!res.ok) throw new Error('expected success');
      expect(new Date(res.remindedAt).getTime()).not.toBeNaN();

      const queue = await service.signingQueue(TENANT_ID);
      const doc = queue
        .find((r) => r.id === appId)!
        .documents.find((d) => d.itemId === 'loan-agreement');
      expect(doc!.remindedAt).toBe(res.remindedAt);
    });

    it('refuses an item that is not awaiting a signature', async () => {
      const appId = await inDocumentation();
      const res = await service.resendSignatureRequest(
        ops(),
        appId,
        'disclosure-statement', // Acknowledged, not Sent for signature
      );
      expect(res).toEqual({
        ok: false,
        error: 'Nothing to resend for this item.',
      });
    });

    it('refuses an unknown item id', async () => {
      const appId = await inDocumentation();
      const res = await service.resendSignatureRequest(
        ops(),
        appId,
        'not-a-real-item',
      );
      expect(res.ok).toBe(false);
    });

    it('refuses a cross-tenant application', async () => {
      const appId = await inDocumentation();
      await expect(
        service.resendSignatureRequest(
          { ...ops(), tenantId: 'other-tenant' },
          appId,
          'loan-agreement',
        ),
      ).rejects.toBeInstanceOf(NotFoundException);
    });
  });

  describe('uploadDocument', () => {
    it('marks an item Received after an accepted upload', async () => {
      const result = await service.create(user(), validDto());
      if (!result.ok) throw new Error('expected success');
      const res = await service.uploadDocument(user(), result.applicationId, {
        itemId: 'gov-id',
        fileName: 'id.pdf',
        sizeBytes: 1_000_000,
        mimeType: 'application/pdf',
        buffer: TEST_FILE_BUFFER,
      });
      expect(res.ok).toBe(true);
      if (!res.ok) throw new Error('expected success');
      expect(res.checklist).toEqual([
        {
          itemId: 'gov-id',
          label: 'Government ID',
          status: 'Received',
          downloadable: true,
          remindedAt: null,
        },
        {
          itemId: 'income-proof',
          label: 'Payslip',
          status: 'Missing',
          downloadable: false,
          remindedAt: null,
        },
      ]);
    });

    it('refuses an unsupported file type, naming the accepted types, leaving the item unchanged', async () => {
      const result = await service.create(user(), validDto());
      if (!result.ok) throw new Error('expected success');
      const res = await service.uploadDocument(user(), result.applicationId, {
        itemId: 'gov-id',
        fileName: 'id.heic',
        sizeBytes: 1_000_000,
        mimeType: 'image/heic',
        buffer: TEST_FILE_BUFFER,
      });
      expect(res).toEqual({
        ok: false,
        error: 'Upload a PDF, JPG, or PNG file.',
      });
      const detail = await service.findOneForTenant(
        TENANT_ID,
        result.applicationId,
      );
      expect(detail.documents.find((d) => d.itemId === 'gov-id')?.status).toBe(
        'Missing',
      );
    });

    it('refuses an oversized file, stating the limit and the actual size, leaving the item unchanged', async () => {
      const result = await service.create(user(), validDto());
      if (!result.ok) throw new Error('expected success');
      const res = await service.uploadDocument(user(), result.applicationId, {
        itemId: 'gov-id',
        fileName: 'id.pdf',
        sizeBytes: 41 * 1024 * 1024,
        mimeType: 'application/pdf',
        buffer: TEST_FILE_BUFFER,
      });
      expect(res).toEqual({
        ok: false,
        error: 'This file is 41.0 MB. The limit is 10 MB.',
      });
      const detail = await service.findOneForTenant(
        TENANT_ID,
        result.applicationId,
      );
      expect(detail.documents.find((d) => d.itemId === 'gov-id')?.status).toBe(
        'Missing',
      );
    });

    it('rejects a write based on a stale documents read (concurrency guard), rather than silently overwriting a write that landed first', async () => {
      // Two real concurrent calls to uploadDocument() naturally serialize
      // under Node/Postgres's own round-trip timing almost every time (the
      // second one simply reads the first's already-committed write and
      // merges correctly - the desired behavior, not a bug). To exercise
      // the guard deterministically, this reproduces the exact scenario it
      // protects against directly: a writer holding a snapshot read BEFORE
      // another write committed, attempting to write after it, using the
      // same guarded-update shape `writeDocuments()` itself uses.
      const result = await service.create(user(), validDto());
      if (!result.ok) throw new Error('expected success');
      const appId = result.applicationId;

      const staleSnapshot =
        (await applications.findOne({ where: { id: appId } }))?.documents ??
        null;

      const firstUpload = await service.uploadDocument(user(), appId, {
        itemId: 'gov-id',
        fileName: 'id.pdf',
        sizeBytes: 1_000_000,
        mimeType: 'application/pdf',
        buffer: TEST_FILE_BUFFER,
      });
      expect(firstUpload.ok).toBe(true);

      const staleWriteQb = applications
        .createQueryBuilder()
        .update(ApplicationEntity)
        .set({
          documents: [
            {
              itemId: 'income-proof',
              label: 'Payslip',
              status: 'Received',
              fileName: 'payslip.pdf',
              sizeBytes: 1_000_000,
              mimeType: 'application/pdf',
              uploadedAt: new Date().toISOString(),
              verifiedAt: null,
            },
          ],
        })
        .where('id = :id', { id: appId });
      if (staleSnapshot === null) {
        staleWriteQb.andWhere('documents IS NULL');
      } else {
        staleWriteQb.andWhere('documents = CAST(:prev AS jsonb)', {
          prev: JSON.stringify(staleSnapshot),
        });
      }
      const staleResult = await staleWriteQb.execute();
      expect(staleResult.affected).toBe(0);

      // The first upload's write is intact - never silently overwritten.
      const detail = await service.findOneForTenant(TENANT_ID, appId);
      expect(detail.documents.find((d) => d.itemId === 'gov-id')?.status).toBe(
        'Received',
      );
    });

    it('refuses an unknown checklist item', async () => {
      const result = await service.create(user(), validDto());
      if (!result.ok) throw new Error('expected success');
      await expect(
        service.uploadDocument(user(), result.applicationId, {
          itemId: 'not-a-real-item',
          fileName: 'id.pdf',
          sizeBytes: 1_000_000,
          mimeType: 'application/pdf',
          buffer: TEST_FILE_BUFFER,
        }),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('refuses to upload once the application is closed', async () => {
      const result = await service.create(
        user(),
        validDto({ amount: 30_000_000 }),
      );
      if (!result.ok) throw new Error('expected success');
      await applications.update(
        { id: result.applicationId },
        { stage: 'Declined' },
      );
      await expect(
        service.uploadDocument(user(), result.applicationId, {
          itemId: 'gov-id',
          fileName: 'id.pdf',
          sizeBytes: 1_000_000,
          mimeType: 'application/pdf',
          buffer: TEST_FILE_BUFFER,
        }),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it("refuses another tenant's application the same way as a missing one", async () => {
      const result = await service.create(user(), validDto());
      if (!result.ok) throw new Error('expected success');
      await expect(
        service.uploadDocument(
          { sub: borrowerId, tenantId: 'another-tenant' },
          result.applicationId,
          {
            itemId: 'gov-id',
            fileName: 'id.pdf',
            sizeBytes: 1_000_000,
            mimeType: 'application/pdf',
            buffer: TEST_FILE_BUFFER,
          },
        ),
      ).rejects.toBeInstanceOf(NotFoundException);
    });

    it('throws a distinct failure when the application store is unreachable', async () => {
      const brokenApplications = {
        findOne: () => Promise.reject(new Error('connection refused')),
      } as unknown as Repository<ApplicationEntity>;
      const brokenService = new ApplicationsService(
        brokenApplications,
        consents,
        profiles,
        users,
        drafts,
        dataSource,
        tenantConfig,
        auditLog,
        coreBanking,
        documentStorage,
        documentTemplates,
        documentSigning,
      );
      await expect(
        brokenService.uploadDocument(
          user(),
          '11111111-1111-1111-1111-111111111111',
          {
            itemId: 'gov-id',
            fileName: 'id.pdf',
            sizeBytes: 1_000_000,
            mimeType: 'application/pdf',
            buffer: TEST_FILE_BUFFER,
          },
        ),
      ).rejects.toBeInstanceOf(ServiceUnavailableException);
    });
  });

  describe('verifyDocument', () => {
    it('moves a Received item to Verified', async () => {
      const result = await service.create(user(), validDto());
      if (!result.ok) throw new Error('expected success');
      await service.uploadDocument(user(), result.applicationId, {
        itemId: 'gov-id',
        fileName: 'id.pdf',
        sizeBytes: 1_000_000,
        mimeType: 'application/pdf',
        buffer: TEST_FILE_BUFFER,
      });
      const res = await service.verifyDocument(
        user(),
        result.applicationId,
        'gov-id',
      );
      expect(res.ok).toBe(true);
      if (!res.ok) throw new Error('expected success');
      expect(res.checklist.find((d) => d.itemId === 'gov-id')?.status).toBe(
        'Verified',
      );
    });

    it('refuses to verify a Missing item', async () => {
      const result = await service.create(user(), validDto());
      if (!result.ok) throw new Error('expected success');
      const res = await service.verifyDocument(
        user(),
        result.applicationId,
        'gov-id',
      );
      expect(res).toEqual({
        ok: false,
        error: 'Only a received document can be verified.',
      });
    });

    it('refuses to verify an already-Verified item', async () => {
      const result = await service.create(user(), validDto());
      if (!result.ok) throw new Error('expected success');
      await service.uploadDocument(user(), result.applicationId, {
        itemId: 'gov-id',
        fileName: 'id.pdf',
        sizeBytes: 1_000_000,
        mimeType: 'application/pdf',
        buffer: TEST_FILE_BUFFER,
      });
      await service.verifyDocument(user(), result.applicationId, 'gov-id');
      const res = await service.verifyDocument(
        user(),
        result.applicationId,
        'gov-id',
      );
      expect(res).toEqual({
        ok: false,
        error: 'Only a received document can be verified.',
      });
    });

    it("refuses another tenant's application the same way as a missing one", async () => {
      const result = await service.create(user(), validDto());
      if (!result.ok) throw new Error('expected success');
      await expect(
        service.verifyDocument(
          { sub: borrowerId, tenantId: 'another-tenant' },
          result.applicationId,
          'gov-id',
        ),
      ).rejects.toBeInstanceOf(NotFoundException);
    });

    it('throws a distinct failure when the application store is unreachable', async () => {
      const brokenApplications = {
        findOne: () => Promise.reject(new Error('connection refused')),
      } as unknown as Repository<ApplicationEntity>;
      const brokenService = new ApplicationsService(
        brokenApplications,
        consents,
        profiles,
        users,
        drafts,
        dataSource,
        tenantConfig,
        auditLog,
        coreBanking,
        documentStorage,
        documentTemplates,
        documentSigning,
      );
      await expect(
        brokenService.verifyDocument(
          user(),
          '11111111-1111-1111-1111-111111111111',
          'gov-id',
        ),
      ).rejects.toBeInstanceOf(ServiceUnavailableException);
    });
  });

  describe('segregationOfDuties', () => {
    const RECOMMENDER_ID = '55555555-5555-5555-5555-555555555555';

    const recommended = (recOver: Partial<Recommendation> = {}) =>
      applications.save(
        applications.create({
          tenantId: TENANT_ID,
          borrowerId,
          productCode: 'PL',
          amount: 15_000_000,
          tenor: 24,
          income: 6_800_000,
          obligations: 750_000,
          purpose: 'Home improvement',
          stage: 'Approval' as const,
          decision: { outcome: 'refer', grade: 'A' } as never,
          recommendation: {
            by: RECOMMENDER_ID,
            decision: 'approve',
            amount: 15_000_000,
            tenor: 24,
            reasonCode: null,
            overrideLevel: null,
            note: null,
            recommendedAt: new Date().toISOString(),
            ...recOver,
          },
        }),
      );

    it('returns empty arrays for a tenant with no decisions or blocked attempts', async () => {
      // A tenant id with no activity anywhere, not the shared TENANT_ID this
      // file's other describe blocks also write to.
      const result = await service.segregationOfDuties(
        `no-activity-${Date.now()}`,
      );
      expect(result).toEqual({ blockedAttempts: [], cleanPairs: [] });
    });

    it('lists a clean maker-checker pair for a normal decision', async () => {
      const app = await recommended();
      const decideResult = await service.decide(user(), app.id, {
        decision: 'approve',
      });
      expect(decideResult.ok).toBe(true);

      const result = await service.segregationOfDuties(TENANT_ID);
      expect(result.cleanPairs).toContainEqual(
        expect.objectContaining({
          applicationId: app.id,
          recommendedBy: RECOMMENDER_ID,
          decidedBy: borrowerId,
          outcome: 'Offer',
        }),
      );
    });

    it('lists a blocked self-approval attempt', async () => {
      const app = await recommended({ by: borrowerId });
      const decideResult = await service.decide(
        { ...user(), email: 'approver@kalinawbank.ph', role: 'approver' },
        app.id,
        { decision: 'approve' },
      );
      expect(decideResult.ok).toBe(false);

      const result = await service.segregationOfDuties(TENANT_ID);
      expect(result.blockedAttempts).toContainEqual(
        expect.objectContaining({
          applicationId: app.id,
          actorId: borrowerId,
          actorEmail: 'approver@kalinawbank.ph',
        }),
      );
    });

    it("never includes another tenant's decided applications", async () => {
      await applications.save(
        applications.create({
          tenantId: 'another-tenant',
          borrowerId,
          productCode: 'PL',
          amount: 15_000_000,
          tenor: 24,
          income: 6_800_000,
          obligations: 750_000,
          purpose: 'Home improvement',
          stage: 'Offer' as const,
          decision: { outcome: 'refer', grade: 'A' } as never,
          reviewerId: borrowerId,
          decidedAt: new Date(),
          recommendation: {
            by: RECOMMENDER_ID,
            decision: 'approve',
            amount: 15_000_000,
            tenor: 24,
            reasonCode: null,
            overrideLevel: null,
            note: null,
            recommendedAt: new Date().toISOString(),
          },
        }),
      );
      const result = await service.segregationOfDuties(TENANT_ID);
      expect(result.cleanPairs).toEqual([]);
    });

    it('throws a distinct failure when the application store is unreachable', async () => {
      const brokenApplications = {
        find: () => Promise.reject(new Error('connection refused')),
      } as unknown as Repository<ApplicationEntity>;
      const brokenService = new ApplicationsService(
        brokenApplications,
        consents,
        profiles,
        users,
        drafts,
        dataSource,
        tenantConfig,
        auditLog,
        coreBanking,
        documentStorage,
        documentTemplates,
        documentSigning,
      );
      await expect(
        brokenService.segregationOfDuties(TENANT_ID),
      ).rejects.toBeInstanceOf(ServiceUnavailableException);
    });
  });

  describe('consentRecords', () => {
    const consentedApplication = async (
      over: Partial<ApplicationEntity> = {},
      channel: ConsentChannel = 'digital',
    ) => {
      const app = await applications.save(
        applications.create({
          tenantId: TENANT_ID,
          borrowerId,
          productCode: 'PL',
          amount: 15_000_000,
          tenor: 24,
          income: 6_800_000,
          obligations: 750_000,
          purpose: 'Home improvement',
          // Disbursed (a closed, "not open" stage) deliberately - this
          // describe block creates several applications against the
          // shared TENANT_ID, and an open stage like Review would leak
          // into the queues-and-pick describe block's own exact-match
          // listing assertions for that same tenant.
          stage: 'Disbursed' as const,
          decision: { outcome: 'refer', grade: 'A' } as never,
          ...over,
        }),
      );
      await consents.save([
        consents.create({
          applicationId: app.id,
          kind: 'credit_check',
          termsVersion: 'v3.2',
          channel,
        }),
        consents.create({
          applicationId: app.id,
          kind: 'terms',
          termsVersion: 'v3.2',
          channel,
        }),
      ]);
      return app;
    };

    it('returns empty for a tenant with no applications', async () => {
      const result = await service.consentRecords(`no-activity-${Date.now()}`);
      expect(result).toEqual([]);
    });

    it('lists every consent record for the tenant, newest-first, with borrower and application details', async () => {
      const app = await consentedApplication();

      const result = await service.consentRecords(TENANT_ID);
      expect(result.length).toBeGreaterThanOrEqual(2);
      expect(result).toContainEqual(
        expect.objectContaining({
          kind: 'credit_check',
          termsVersion: 'v3.2',
          channel: 'digital',
          applicationId: app.id,
          productCode: 'PL',
          borrowerId,
          borrowerEmail: 'app-intake-test@email.com',
        }),
      );
      // newest-first: every capturedAt is >= the next entry's
      for (let i = 0; i + 1 < result.length; i++) {
        expect(new Date(result[i].capturedAt).getTime()).toBeGreaterThanOrEqual(
          new Date(result[i + 1].capturedAt).getTime(),
        );
      }
    });

    it('filters by consent kind', async () => {
      await consentedApplication();

      const result = await service.consentRecords(TENANT_ID, {
        kind: 'terms',
      });
      expect(result.length).toBeGreaterThanOrEqual(1);
      expect(result.every((r) => r.kind === 'terms')).toBe(true);
    });

    it('filters by channel', async () => {
      const tenantId = `channel-filter-${Date.now()}`;
      await consentedApplication({ tenantId }, 'digital');
      await consentedApplication({ tenantId }, 'branch');

      const result = await service.consentRecords(tenantId, {
        channel: 'branch',
      });
      expect(result.length).toBeGreaterThanOrEqual(1);
      expect(result.every((r) => r.channel === 'branch')).toBe(true);
    });

    it('searches by borrower email', async () => {
      const other = await users.save(
        users.create({
          tenantId: TENANT_ID,
          email: 'other-borrower@email.com',
          passwordHash: 'unused-in-this-test',
          appScope: 'borrower',
          role: 'borrower',
          name: 'Other Borrower',
        }),
      );
      await consentedApplication();
      await consentedApplication({ borrowerId: other.id });

      const result = await service.consentRecords(TENANT_ID, {
        search: 'other-borrower@email.com',
      });
      expect(result.length).toBeGreaterThanOrEqual(1);
      expect(
        result.every((r) => r.borrowerEmail === 'other-borrower@email.com'),
      ).toBe(true);
    });

    it('searches by application id', async () => {
      const first = await consentedApplication();
      const second = await consentedApplication();

      const result = await service.consentRecords(TENANT_ID, {
        search: second.id,
      });
      expect(result.length).toBeGreaterThanOrEqual(1);
      expect(result.every((r) => r.applicationId === second.id)).toBe(true);
      expect(result.some((r) => r.applicationId === first.id)).toBe(false);
    });

    it("never includes another tenant's consent records", async () => {
      const otherTenantUser = await users.save(
        users.create({
          tenantId: 'another-tenant',
          email: 'other-tenant-borrower@email.com',
          passwordHash: 'unused-in-this-test',
          appScope: 'borrower',
          role: 'borrower',
          name: 'Other Tenant Borrower',
        }),
      );
      await consentedApplication({
        tenantId: 'another-tenant',
        borrowerId: otherTenantUser.id,
      });

      const result = await service.consentRecords(TENANT_ID);
      expect(
        result.every(
          (r) => r.borrowerEmail !== 'other-tenant-borrower@email.com',
        ),
      ).toBe(true);
    });

    it('throws a distinct failure when the application store is unreachable', async () => {
      const brokenApplications = {
        find: () => Promise.reject(new Error('connection refused')),
      } as unknown as Repository<ApplicationEntity>;
      const brokenService = new ApplicationsService(
        brokenApplications,
        consents,
        profiles,
        users,
        drafts,
        dataSource,
        tenantConfig,
        auditLog,
        coreBanking,
        documentStorage,
        documentTemplates,
        documentSigning,
      );
      await expect(
        brokenService.consentRecords(TENANT_ID),
      ).rejects.toBeInstanceOf(ServiceUnavailableException);
    });
  });

  describe('analyzeBankStatement', () => {
    const pendingBankStatement = (over: Partial<ApplicationEntity> = {}) =>
      applications.save(
        applications.create({
          tenantId: TENANT_ID,
          borrowerId,
          productCode: 'PL',
          amount: 15_000_000,
          tenor: 24,
          income: 6_800_000,
          obligations: 750_000,
          purpose: 'Home improvement',
          stage: 'Info requested' as const,
          infoRequestItems: ['ri1'],
          infoRequestMessage: 'Please upload your bank statements.',
          decision: { outcome: 'refer', grade: 'A' } as never,
          ...over,
        }),
      );

    it('runs the simulated analysis and writes it, leaving decision unchanged', async () => {
      const app = await pendingBankStatement();
      const res = await service.analyzeBankStatement(user(), app.id, {
        fileName: 'statement.pdf',
        sizeBytes: 1_000_000,
        mimeType: 'application/pdf',
        buffer: TEST_FILE_BUFFER,
      });
      expect(res.ok).toBe(true);
      if (!res.ok) throw new Error('expected success');
      expect(res.analysis.estimatedMonthlySalaryCredit).toBe(
        Math.round(6_800_000 * 0.92),
      );
      expect(res.analysis.monthsOfCoverage).toBe(3);
      expect(res.analysis.recommendedAmount).toBeLessThanOrEqual(15_000_000);
      const stored = await applications.findOne({ where: { id: app.id } });
      expect(stored?.bankStatementAnalysis).toEqual(res.analysis);
      expect(stored?.decision).toEqual(app.decision);
    });

    it('refuses when no bank statement is currently requested', async () => {
      const app = await pendingBankStatement({ infoRequestItems: ['ri2'] });
      await expect(
        service.analyzeBankStatement(user(), app.id, {
          fileName: 'statement.pdf',
          sizeBytes: 1_000_000,
          mimeType: 'application/pdf',
          buffer: TEST_FILE_BUFFER,
        }),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('refuses when the application is not Info requested at all', async () => {
      const app = await pendingBankStatement({
        stage: 'Review' as const,
        infoRequestItems: null,
      });
      await expect(
        service.analyzeBankStatement(user(), app.id, {
          fileName: 'statement.pdf',
          sizeBytes: 1_000_000,
          mimeType: 'application/pdf',
          buffer: TEST_FILE_BUFFER,
        }),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('refuses an unsupported file type, leaving any prior analysis unchanged', async () => {
      const app = await pendingBankStatement();
      const res = await service.analyzeBankStatement(user(), app.id, {
        fileName: 'statement.heic',
        sizeBytes: 1_000_000,
        mimeType: 'image/heic',
        buffer: TEST_FILE_BUFFER,
      });
      expect(res).toEqual({
        ok: false,
        error: 'Upload a PDF, JPG, or PNG file.',
      });
      const stored = await applications.findOne({ where: { id: app.id } });
      expect(stored?.bankStatementAnalysis).toBeNull();
    });

    it('refuses an oversized file, stating the limit and the actual size', async () => {
      const app = await pendingBankStatement();
      const res = await service.analyzeBankStatement(user(), app.id, {
        fileName: 'statement.pdf',
        sizeBytes: 41 * 1024 * 1024,
        mimeType: 'application/pdf',
        buffer: TEST_FILE_BUFFER,
      });
      expect(res).toEqual({
        ok: false,
        error: 'This file is 41.0 MB. The limit is 10 MB.',
      });
    });

    it('rejects a write based on a stale analysis read (concurrency guard)', async () => {
      const app = await pendingBankStatement();
      const staleSnapshot =
        (await applications.findOne({ where: { id: app.id } }))
          ?.bankStatementAnalysis ?? null;

      const firstRun = await service.analyzeBankStatement(user(), app.id, {
        fileName: 'statement.pdf',
        sizeBytes: 1_000_000,
        mimeType: 'application/pdf',
        buffer: TEST_FILE_BUFFER,
      });
      expect(firstRun.ok).toBe(true);

      const staleWriteQb = applications
        .createQueryBuilder()
        .update(ApplicationEntity)
        .set({
          bankStatementAnalysis: {
            estimatedMonthlySalaryCredit: 1,
            monthsOfCoverage: 3,
            recurringObligations: 1,
            averageDailyBalance: 1,
            returnedItemsCount: 0,
            recommendedAmount: 1,
          },
        })
        .where('id = :id', { id: app.id });
      if (staleSnapshot === null) {
        staleWriteQb.andWhere('bank_statement_analysis IS NULL');
      } else {
        staleWriteQb.andWhere(
          'bank_statement_analysis = CAST(:prev AS jsonb)',
          {
            prev: JSON.stringify(staleSnapshot),
          },
        );
      }
      const staleResult = await staleWriteQb.execute();
      expect(staleResult.affected).toBe(0);
    });

    it("refuses another tenant's application the same way as a missing one", async () => {
      const app = await pendingBankStatement();
      await expect(
        service.analyzeBankStatement(
          { sub: borrowerId, tenantId: 'another-tenant' },
          app.id,
          {
            fileName: 'statement.pdf',
            sizeBytes: 1_000_000,
            mimeType: 'application/pdf',
            buffer: TEST_FILE_BUFFER,
          },
        ),
      ).rejects.toBeInstanceOf(NotFoundException);
    });

    it('throws a distinct failure when the application store is unreachable', async () => {
      const brokenApplications = {
        findOne: () => Promise.reject(new Error('connection refused')),
      } as unknown as Repository<ApplicationEntity>;
      const brokenService = new ApplicationsService(
        brokenApplications,
        consents,
        profiles,
        users,
        drafts,
        dataSource,
        tenantConfig,
        auditLog,
        coreBanking,
        documentStorage,
        documentTemplates,
        documentSigning,
      );
      await expect(
        brokenService.analyzeBankStatement(
          user(),
          '11111111-1111-1111-1111-111111111111',
          {
            fileName: 'statement.pdf',
            sizeBytes: 1_000_000,
            mimeType: 'application/pdf',
            buffer: TEST_FILE_BUFFER,
          },
        ),
      ).rejects.toBeInstanceOf(ServiceUnavailableException);
    });
  });

  describe('findMineForBorrower', () => {
    it("returns only the caller's own applications for their tenant", async () => {
      const result = await service.create(user(), validDto());
      if (!result.ok) throw new Error('expected success');

      const rows = await service.findMineForBorrower(user());
      expect(rows.map((r) => r.id)).toEqual([result.applicationId]);
      expect(rows[0]).toMatchObject({
        productCode: 'PL',
        amount: 15_000_000,
        tenor: 24,
        outcome: 'approve',
        declineReasonCode: null,
      });
      // Never the internal fields a borrower shouldn't see.
      expect(rows[0]).not.toHaveProperty('score');
      expect(rows[0]).not.toHaveProperty('grade');
      expect(rows[0]).not.toHaveProperty('reviewerId');
    });

    it("never includes another borrower's application, same tenant", async () => {
      const otherBorrower = await users.save(
        users.create({
          tenantId: TENANT_ID,
          email: 'other-borrower-test@email.com',
          passwordHash: 'unused-in-this-test',
          appScope: 'borrower',
          role: 'borrower',
          name: 'Other Borrower',
        }),
      );
      await applications.save(
        applications.create({
          tenantId: TENANT_ID,
          borrowerId: otherBorrower.id,
          productCode: 'SL',
          amount: 9_000_000,
          tenor: 12,
          income: 4_000_000,
          obligations: 500_000,
          purpose: 'Other borrower',
          stage: 'Offer' as const,
          decision: { outcome: 'approve' } as never,
        }),
      );
      const result = await service.create(user(), validDto());
      if (!result.ok) throw new Error('expected success');

      const rows = await service.findMineForBorrower(user());
      expect(rows.map((r) => r.id)).toEqual([result.applicationId]);

      await consents.query(
        'DELETE FROM consents WHERE application_id IN (SELECT id FROM applications WHERE borrower_id = $1)',
        [otherBorrower.id],
      );
      await applications.query(
        'DELETE FROM applications WHERE borrower_id = $1',
        [otherBorrower.id],
      );
      await users.query('DELETE FROM users WHERE id = $1', [otherBorrower.id]);
    });

    it("never includes another tenant's application, even with a colliding borrower id", async () => {
      await applications.save(
        applications.create({
          tenantId: 'another-tenant',
          borrowerId,
          productCode: 'PL',
          amount: 15_000_000,
          tenor: 24,
          income: 6_800_000,
          obligations: 750_000,
          purpose: 'Home improvement',
          stage: 'Offer' as const,
          decision: { outcome: 'approve' } as never,
        }),
      );
      const rows = await service.findMineForBorrower(user());
      expect(rows).toHaveLength(0);
    });

    it('throws a distinct failure when the application store is unreachable', async () => {
      const brokenApplications = {
        find: () => Promise.reject(new Error('connection refused')),
      } as unknown as Repository<ApplicationEntity>;
      const brokenService = new ApplicationsService(
        brokenApplications,
        consents,
        profiles,
        users,
        drafts,
        dataSource,
        tenantConfig,
        auditLog,
        coreBanking,
        documentStorage,
        documentTemplates,
        documentSigning,
      );
      await expect(
        brokenService.findMineForBorrower(user()),
      ).rejects.toBeInstanceOf(ServiceUnavailableException);
    });
  });

  describe('queues and pick', () => {
    const openApp = (over: Partial<ApplicationEntity> = {}) =>
      applications.save(
        applications.create({
          tenantId: TENANT_ID,
          borrowerId,
          productCode: 'PL',
          amount: 15_000_000,
          tenor: 24,
          income: 6_800_000,
          obligations: 750_000,
          purpose: 'Home improvement',
          stage: 'Review' as const,
          decision: { outcome: 'refer', grade: 'A' } as never,
          ...over,
        }),
      );

    it('lists only the applications assigned to the caller under the mine filter', async () => {
      const mine = await openApp({ assigneeId: borrowerId, productCode: 'PL' });
      await openApp({ productCode: 'SL' }); // unassigned, same tenant - must not appear under "mine"
      const rows = await service.findAllForTenant(user(), { queue: 'mine' });
      expect(rows.map((r) => r.id)).toEqual([mine.id]);
    });

    it('lists only unassigned Review-stage applications under the unassigned filter', async () => {
      const unassigned = await openApp({ productCode: 'PL' });
      await openApp({ productCode: 'SL', assigneeId: borrowerId }); // assigned - must not appear
      const rows = await service.findAllForTenant(user(), {
        queue: 'unassigned',
      });
      expect(rows.map((r) => r.id)).toEqual([unassigned.id]);
    });

    it("never leaks another tenant's application into mine or unassigned, even with a colliding assignee/borrower id", async () => {
      // Same borrowerId/assigneeId as the caller, but a different tenant -
      // proves the queue filters are never satisfied by assigneeId/stage
      // alone; tenantId must always be ANDed in too.
      await openApp({
        tenantId: 'another-tenant',
        assigneeId: borrowerId,
        productCode: 'PL',
      });
      await openApp({ tenantId: 'another-tenant', productCode: 'SL' });
      const mine = await service.findAllForTenant(user(), { queue: 'mine' });
      const unassigned = await service.findAllForTenant(user(), {
        queue: 'unassigned',
      });
      expect(mine).toHaveLength(0);
      expect(unassigned).toHaveLength(0);
    });

    it('refuses an unassigned-queue request with a conflicting explicit stage filter', async () => {
      await expect(
        service.findAllForTenant(user(), {
          queue: 'unassigned',
          stage: 'Offer',
        }),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('allows an unassigned-queue request with a redundant but consistent stage filter', async () => {
      const unassigned = await openApp();
      const rows = await service.findAllForTenant(user(), {
        queue: 'unassigned',
        stage: 'Review',
      });
      expect(rows.map((r) => r.id)).toEqual([unassigned.id]);
    });

    it('lists Review and Info-requested stage applications tenant-wide under the team filter, regardless of assignee', async () => {
      const otherOfficerId = '33333333-3333-3333-3333-333333333333';
      const review = await openApp({ productCode: 'PL' });
      const infoRequested = await openApp({
        productCode: 'SL',
        stage: 'Info requested' as const,
        assigneeId: otherOfficerId,
      });
      // A third app in e.g. Approval (not in the team pool) can't be added
      // here too: idx_applications_open_per_product allows only one
      // open-stage row per (borrower, product), and both products are
      // already used above. The stage boundary itself is covered by the
      // "refuses a team-queue request with a stage filter outside the team
      // pool" test below.
      const rows = await service.findAllForTenant(user(), { queue: 'team' });
      expect(rows.map((r) => r.id).sort()).toEqual(
        [review.id, infoRequested.id].sort(),
      );
    });

    it('refuses a team-queue request with a stage filter outside the team pool', async () => {
      await expect(
        service.findAllForTenant(user(), { queue: 'team', stage: 'Approval' }),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('allows a team-queue request narrowed to one of its own stages', async () => {
      const review = await openApp({ productCode: 'PL' });
      await openApp({ productCode: 'SL', stage: 'Info requested' as const });
      const rows = await service.findAllForTenant(user(), {
        queue: 'team',
        stage: 'Review',
      });
      expect(rows.map((r) => r.id)).toEqual([review.id]);
    });

    it('resolves the real applicant name and referral reason on every list row', async () => {
      const app = await openApp({
        decision: {
          outcome: 'refer',
          grade: 'A',
          trigger: 'Thin bureau file',
        } as never,
      });
      const rows = await service.findAllForTenant(user(), {});
      const row = rows.find((r) => r.id === app.id)!;
      expect(row.applicantName).toBe('Test Borrower');
      expect(row.referralReason).toBe('Thin bureau file');
    });

    it('reports real queue counts (mine, team, unassigned, pastSla, bankWideOpen)', async () => {
      // Deltas, not absolute totals: `team`/`unassigned`/`bankWideOpen` are
      // genuinely tenant-wide counts, so they must tolerate any unrelated
      // row already in this shared tenant (including this suite's own
      // documented, pre-existing cross-run DB pollution) the same way
      // every other list-shape assertion in this file does by checking
      // specific ids rather than array length.
      const before = await service.queueCounts(user());
      await openApp({ productCode: 'PL', assigneeId: borrowerId }); // mine, also in the team pool
      await openApp({ productCode: 'SL' }); // unassigned, also in the team pool
      await openApp({ productCode: 'PL', stage: 'Disbursed' as const }); // not open, not team - shares PL, fine (Disbursed isn't constrained)
      const after = await service.queueCounts(user());
      expect(after.mine - before.mine).toBe(1);
      expect(after.team - before.team).toBe(2);
      expect(after.unassigned - before.unassigned).toBe(1);
      expect(after.bankWideOpen - before.bankWideOpen).toBe(2);
      expect(after.pastSla - before.pastSla).toBe(0);
    });

    it("scopes a branch role's My/Unassigned queues and KPI counts to their own branch only", async () => {
      const otherBorrower = await users.save(
        users.create({
          tenantId: TENANT_ID,
          email: 'branch-scoping-other-borrower@kalinaw.test',
          passwordHash: 'x',
          appScope: 'borrower',
          role: 'borrower',
          name: 'Other Borrower',
        }),
      );
      const branchUser = await users.save(
        users.create({
          tenantId: TENANT_ID,
          email: 'branch-scoping-test@kalinaw.test',
          passwordHash: 'x',
          appScope: 'staff',
          role: 'branch',
          name: 'Branch Scoping Test',
          branch: 'Cebu',
        }),
      );
      const branchCaller = {
        sub: branchUser.id,
        tenantId: TENANT_ID,
        role: 'branch',
      };
      // Own-branch, assigned to this branch officer - must appear in "mine".
      const ownBranchMine = await openApp({
        productCode: 'PL',
        assigneeId: branchUser.id,
        branch: 'Cebu',
      });
      // Another branch, same assignee id - proves the filter is ANDed with
      // branch, not satisfied by assigneeId alone.
      await openApp({
        productCode: 'SL',
        assigneeId: branchUser.id,
        branch: 'Davao',
      });
      // Own-branch, unassigned, different borrower so it doesn't collide
      // with the two open (borrower, product) rows above.
      const ownBranchUnassigned = await openApp({
        borrowerId: otherBorrower.id,
        productCode: 'PL',
        branch: 'Cebu',
      });
      const mine = await service.findAllForTenant(branchCaller, {
        queue: 'mine',
      });
      expect(mine.map((r) => r.id)).toEqual([ownBranchMine.id]);
      const unassigned = await service.findAllForTenant(branchCaller, {
        queue: 'unassigned',
      });
      expect(unassigned.map((r) => r.id)).toEqual([ownBranchUnassigned.id]);
      const counts = await service.queueCounts(branchCaller);
      expect(counts.mine).toBe(1);
      expect(counts.unassigned).toBe(1);
    });

    it('fails closed - a branch role caller whose own account has no branch recorded sees nothing, never every NULL-branch application', async () => {
      const unconfiguredBranchUser = await users.save(
        users.create({
          tenantId: TENANT_ID,
          email: 'branch-unconfigured-test@kalinaw.test',
          passwordHash: 'x',
          appScope: 'staff',
          role: 'branch',
          name: 'Unconfigured Branch Officer',
          branch: null,
        }),
      );
      const unconfiguredCaller = {
        sub: unconfiguredBranchUser.id,
        tenantId: TENANT_ID,
        role: 'branch',
      };
      // A digital-channel application (branch: null) exists in the same
      // tenant - the bug this guards against would match it.
      await openApp({ productCode: 'PL' });
      const mine = await service.findAllForTenant(unconfiguredCaller, {
        queue: 'mine',
      });
      const unassigned = await service.findAllForTenant(unconfiguredCaller, {
        queue: 'unassigned',
      });
      expect(mine).toEqual([]);
      expect(unassigned).toEqual([]);
      const counts = await service.queueCounts(unconfiguredCaller);
      expect(counts).toEqual({
        mine: 0,
        team: 0,
        unassigned: 0,
        pastSla: 0,
        bankWideOpen: 0,
      });
    });

    it('picks an unassigned Review-stage application, recording the assignee and time', async () => {
      const app = await openApp();
      const result = await service.pick(user(), app.id);
      expect(result).toEqual({ ok: true });
      const stored = await applications.findOne({ where: { id: app.id } });
      expect(stored?.assigneeId).toBe(borrowerId);
      expect(stored?.assignedAt).toBeInstanceOf(Date);
    });

    it('refuses to pick an already-assigned application', async () => {
      const otherOfficerId = '22222222-2222-2222-2222-222222222222';
      const app = await openApp({ assigneeId: otherOfficerId });
      const result = await service.pick(user(), app.id);
      expect(result.ok).toBe(false);
      const stored = await applications.findOne({ where: { id: app.id } });
      expect(stored?.assigneeId).toBe(otherOfficerId);
    });

    it('refuses to pick an application not in Review', async () => {
      const app = await openApp({ stage: 'Offer' as const });
      await expect(service.pick(user(), app.id)).rejects.toBeInstanceOf(
        BadRequestException,
      );
    });

    it("refuses to pick another tenant's application, same as a missing one", async () => {
      const app = await openApp();
      await expect(
        service.pick({ sub: borrowerId, tenantId: 'another-tenant' }, app.id),
      ).rejects.toBeInstanceOf(NotFoundException);
    });

    it('lets exactly one of two concurrent picks on the same application win', async () => {
      const app = await openApp();
      const otherOfficerId = '33333333-3333-3333-3333-333333333333';
      const won = await countWon([
        service.pick(user(), app.id),
        service.pick({ sub: otherOfficerId, tenantId: TENANT_ID }, app.id),
      ]);
      expect(won).toBe(1);
    });

    it('throws a distinct failure when the application store is unreachable', async () => {
      const brokenApplications = {
        findOne: () => Promise.reject(new Error('connection refused')),
      } as unknown as Repository<ApplicationEntity>;
      const brokenService = new ApplicationsService(
        brokenApplications,
        consents,
        profiles,
        users,
        drafts,
        dataSource,
        tenantConfig,
        auditLog,
        coreBanking,
        documentStorage,
        documentTemplates,
        documentSigning,
      );
      await expect(
        brokenService.pick(user(), '11111111-1111-1111-1111-111111111111'),
      ).rejects.toBeInstanceOf(ServiceUnavailableException);
    });

    it('refuses a malformed id as not-found, never reaching the database', async () => {
      await expect(service.pick(user(), 'not-a-uuid')).rejects.toBeInstanceOf(
        NotFoundException,
      );
    });
  });

  describe('SLA and information requests', () => {
    const openApp = (over: Partial<ApplicationEntity> = {}) =>
      applications.save(
        applications.create({
          tenantId: TENANT_ID,
          borrowerId,
          productCode: 'PL',
          amount: 15_000_000,
          tenor: 24,
          income: 6_800_000,
          obligations: 750_000,
          purpose: 'Home improvement',
          stage: 'Review' as const,
          decision: { outcome: 'refer', grade: 'A' } as never,
          stageEnteredAt: new Date(),
          ...over,
        }),
      );

    it('reports hours left for a Review-stage application', async () => {
      await openApp();
      const rows = await service.findAllForTenant(user(), {});
      expect(rows[0]?.slaHoursLeft).toBe(SLA_HOURS.Review);
    });

    it('reports no SLA for a terminal stage', async () => {
      await openApp({
        stage: 'Declined' as const,
        decision: { outcome: 'decline', grade: null } as never,
      });
      const rows = await service.findAllForTenant(user(), {});
      expect(rows[0]?.slaHoursLeft).toBeNull();
    });

    it('requests information, moving to Info requested with a fresh SLA window', async () => {
      const app = await openApp();
      const result = await service.requestInfo(user(), app.id, {
        items: [INFO_REQUEST_ITEM_IDS[0]],
        message: 'Please upload your statements.',
      });
      expect(result).toEqual({ ok: true });
      const stored = await applications.findOne({ where: { id: app.id } });
      expect(stored?.stage).toBe('Info requested');
      expect(stored?.infoRequestItems).toEqual([INFO_REQUEST_ITEM_IDS[0]]);
      expect(stored?.infoRequestMessage).toBe('Please upload your statements.');
      const detail = await service.findOneForTenant(TENANT_ID, app.id);
      expect(detail.slaHoursLeft).toBe(SLA_HOURS['Info requested']);
    });

    it('refuses to request information for an application not in Review', async () => {
      const app = await openApp({ stage: 'Offer' as const });
      await expect(
        service.requestInfo(user(), app.id, {
          items: [INFO_REQUEST_ITEM_IDS[0]],
          message: 'Please upload your statements.',
        }),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it("refuses to request information for another tenant's application", async () => {
      const app = await openApp();
      await expect(
        service.requestInfo(
          { sub: borrowerId, tenantId: 'another-tenant' },
          app.id,
          { items: [INFO_REQUEST_ITEM_IDS[0]], message: 'Hi' },
        ),
      ).rejects.toBeInstanceOf(NotFoundException);
    });

    it('resolves an information request, moving back to Review', async () => {
      const app = await openApp({
        stage: 'Info requested' as const,
        infoRequestItems: [INFO_REQUEST_ITEM_IDS[0]],
        infoRequestMessage: 'Please upload your statements.',
      });
      const result = await service.resolveInfo(user(), app.id);
      expect(result).toEqual({ ok: true });
      const stored = await applications.findOne({ where: { id: app.id } });
      expect(stored?.stage).toBe('Review');
      expect(stored?.infoRequestItems).toBeNull();
      expect(stored?.infoRequestMessage).toBeNull();
    });

    it('refuses to resolve an application not awaiting information', async () => {
      const app = await openApp();
      await expect(service.resolveInfo(user(), app.id)).rejects.toBeInstanceOf(
        BadRequestException,
      );
    });

    it('lets exactly one of two concurrent resolve attempts win', async () => {
      const app = await openApp({ stage: 'Info requested' as const });
      const won = await countWon([
        service.resolveInfo(user(), app.id),
        service.resolveInfo(user(), app.id),
      ]);
      expect(won).toBe(1);
    });

    it('lets exactly one of two concurrent request-info attempts win', async () => {
      const app = await openApp();
      const won = await countWon([
        service.requestInfo(user(), app.id, {
          items: [INFO_REQUEST_ITEM_IDS[0]],
          message: 'First request.',
        }),
        service.requestInfo(user(), app.id, {
          items: [INFO_REQUEST_ITEM_IDS[1]],
          message: 'Second request.',
        }),
      ]);
      expect(won).toBe(1);
    });

    it('throws a distinct failure when the application store is unreachable (requestInfo)', async () => {
      const brokenApplications = {
        findOne: () => Promise.reject(new Error('connection refused')),
      } as unknown as Repository<ApplicationEntity>;
      const brokenService = new ApplicationsService(
        brokenApplications,
        consents,
        profiles,
        users,
        drafts,
        dataSource,
        tenantConfig,
        auditLog,
        coreBanking,
        documentStorage,
        documentTemplates,
        documentSigning,
      );
      await expect(
        brokenService.requestInfo(
          user(),
          '11111111-1111-1111-1111-111111111111',
          { items: [INFO_REQUEST_ITEM_IDS[0]], message: 'Hi' },
        ),
      ).rejects.toBeInstanceOf(ServiceUnavailableException);
    });
  });

  describe('createBranchAssisted', () => {
    const OFFICER = {
      sub: '77777777-7777-7777-7777-777777777777',
      tenantId: TENANT_ID,
      email: 'officer@kalinaw.test',
      role: 'officer',
    };

    it('provisions a new-to-bank customer, submits through the real decision pipeline, and audit-logs the officer', async () => {
      const result = await service.createBranchAssisted(
        OFFICER,
        validBranchDto(),
      );
      expect(result.ok).toBe(true);

      const customer = await users.findOne({
        where: { tenantId: TENANT_ID, email: 'branch-walkin-test@email.com' },
      });
      expect(customer).not.toBeNull();
      expect(customer?.passwordHash).toBeNull();
      expect(customer?.role).toBe('borrower');

      const profile = await profiles.findOne({
        where: { userId: customer!.id, tenantId: TENANT_ID },
      });
      expect(profile).not.toBeNull();
      expect(profile?.age).toBe(30);
      expect(profile?.yearsAsCustomer).toBe(0);
      expect(profile).toMatchObject({
        bureauScore: 650,
        tradeLines: 1,
        utilisationPct: 0,
        delinquencies: 0,
        depositBalance: 5_000_000,
        monthlyInflows: 3_000_000,
        existingLoans: 0,
      });
      expect(profile?.governmentIdNumber).toMatch(/^\d{12}$/);

      if (!result.ok) throw new Error('expected success');
      const application = await applications.findOne({
        where: { id: result.applicationId },
      });
      expect(application?.borrowerId).toBe(customer!.id);

      const consentRows = await consents.find({
        where: { applicationId: result.applicationId },
      });
      expect(consentRows.length).toBeGreaterThan(0);
      expect(consentRows.every((c) => c.channel === 'branch')).toBe(true);

      // Filtered to this run's own fresh application id, not asserted as
      // the table's total count - audit_log is append-only (see
      // AuditLogService's own design.md) and isn't reset between runs.
      const logs = await auditLogRepo.find({
        where: { tenantId: TENANT_ID, action: 'branch_application_submitted' },
      });
      const log = logs.find(
        (l) =>
          (l.detail as { applicationId?: string }).applicationId ===
          result.applicationId,
      );
      expect(log).toMatchObject({
        actorId: OFFICER.sub,
        actorEmail: OFFICER.email,
        actorRole: OFFICER.role,
        reason: 'branch_assisted_intake',
      });
      expect(log?.detail).toMatchObject({
        borrowerId: customer!.id,
        ok: true,
        applicationId: result.applicationId,
      });
      // No borrower contact detail in the audit log, per AGENTS.md's "No PII
      // in logs" rule - borrowerId alone is sufficient to correlate.
      expect(log?.detail).not.toHaveProperty('borrowerEmail');
    });

    it('reuses the same customer record for a returning email instead of provisioning a duplicate', async () => {
      const first = await service.createBranchAssisted(
        OFFICER,
        validBranchDto({
          customerEmail: 'branch-returning-test@email.com',
          product: 'PL',
        }),
      );
      expect(first.ok).toBe(true);
      if (!first.ok) throw new Error('expected success');
      // Different product so the second submission isn't blocked by the
      // duplicate-open-application rule - this test is about customer
      // identity reuse, not that rule.
      const second = await service.createBranchAssisted(
        OFFICER,
        validBranchDto({
          customerEmail: 'branch-returning-test@email.com',
          product: 'SL',
          amount: 10_000_000,
          tenor: 12,
        }),
      );
      expect(second.ok).toBe(true);
      if (!second.ok) throw new Error('expected success');

      const customers = await users.find({
        where: {
          tenantId: TENANT_ID,
          email: 'branch-returning-test@email.com',
        },
      });
      expect(customers).toHaveLength(1);

      const firstApp = await applications.findOne({
        where: { id: first.applicationId },
      });
      const secondApp = await applications.findOne({
        where: { id: second.applicationId },
      });
      expect(firstApp?.borrowerId).toBe(customers[0]?.id);
      expect(secondApp?.borrowerId).toBe(customers[0]?.id);

      // Filtered to this run's own two fresh application ids - see the
      // first test's comment on why this isn't a total-count assertion.
      const logs = await auditLogRepo.find({
        where: { tenantId: TENANT_ID, action: 'branch_application_submitted' },
      });
      const ownIds = new Set([first.applicationId, second.applicationId]);
      const ownLogs = logs.filter((l) =>
        ownIds.has(
          (l.detail as { applicationId?: string }).applicationId ?? '',
        ),
      );
      expect(ownLogs).toHaveLength(2);
    });

    it('still runs the product/consent validation that submitApplication enforces for the digital channel', async () => {
      const result = await service.createBranchAssisted(
        OFFICER,
        validBranchDto({ consentTerms: false }),
      );
      expect(result).toEqual({
        ok: false,
        error: 'Please provide the terms and conditions.',
      });
      // The customer is still provisioned even when the application itself
      // is rejected - capturing a real customer identity isn't contingent
      // on this one submission succeeding.
      const customer = await users.findOne({
        where: { tenantId: TENANT_ID, email: 'branch-walkin-test@email.com' },
      });
      expect(customer).not.toBeNull();

      // Filtered to this run's own fresh customer id - see the first test's
      // comment on why this isn't a total-count assertion.
      const logs = await auditLogRepo.find({
        where: { tenantId: TENANT_ID, action: 'branch_application_submitted' },
      });
      const log = logs.find(
        (l) =>
          (l.detail as { borrowerId?: string }).borrowerId === customer!.id,
      );
      expect(log?.detail).toMatchObject({ ok: false, applicationId: null });
    });

    it("sets the created application's branch from the submitting officer's own branch", async () => {
      const branchOfficer = await users.save(
        users.create({
          tenantId: TENANT_ID,
          email: 'branch-officer-scoped-test@kalinaw.test',
          passwordHash: 'x',
          appScope: 'staff',
          role: 'branch',
          name: 'Scoped Branch Officer',
          branch: 'Quezon City',
        }),
      );
      const result = await service.createBranchAssisted(
        {
          sub: branchOfficer.id,
          tenantId: TENANT_ID,
          email: branchOfficer.email,
          role: 'branch',
        },
        validBranchDto({ customerEmail: 'branch-scoped-customer@email.com' }),
      );
      expect(result.ok).toBe(true);
      if (!result.ok) throw new Error('expected success');
      const application = await applications.findOne({
        where: { id: result.applicationId },
      });
      expect(application?.branch).toBe('Quezon City');
    });

    it('leaves the application branch null when the submitting officer has no branch recorded (defensive, not expected in practice)', async () => {
      const result = await service.createBranchAssisted(
        OFFICER,
        validBranchDto(),
      );
      expect(result.ok).toBe(true);
      if (!result.ok) throw new Error('expected success');
      const application = await applications.findOne({
        where: { id: result.applicationId },
      });
      expect(application?.branch).toBeNull();
    });
  });

  describe('estimate', () => {
    it('returns a real monthly repayment for a valid request and creates no application', async () => {
      const before = await applications.count();
      const result = service.estimate({
        product: 'PL',
        amount: PRODUCTS.PL.min,
        tenor: 12,
      });
      expect(result.ok).toBe(true);
      expect(result).toMatchObject({ ok: true });
      if (result.ok) expect(result.monthlyPayment).toBeGreaterThan(0);
      const after = await applications.count();
      expect(after).toBe(before);
    });

    it('rejects an amount outside the product limits, naming the actual limits', () => {
      const result = service.estimate({
        product: 'PL',
        amount: PRODUCTS.PL.max + 1,
        tenor: 12,
      });
      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.error).toContain('Enter an amount between');
      }
    });

    it('rejects a tenor outside the product limits, naming the actual limits', () => {
      const result = service.estimate({
        product: 'PL',
        amount: PRODUCTS.PL.min,
        tenor: PRODUCTS.PL.tenorMax + 1,
      });
      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.error).toContain('Enter a term between');
      }
    });
  });

  describe('saveDraft and getDraft', () => {
    afterEach(async () => {
      await drafts.query(
        'DELETE FROM application_drafts WHERE borrower_id = $1',
        [borrowerId],
      );
    });

    it('saves a partial draft and creates no application', async () => {
      const draft = await service.saveDraft(borrowerId, TENANT_ID, 'PL', {
        amount: 100_000,
      });
      expect(draft).toMatchObject({ amount: 100_000, tenor: null });
      expect(await applications.count()).toBe(0);
    });

    it('resumes a previously saved draft', async () => {
      await service.saveDraft(borrowerId, TENANT_ID, 'PL', {
        amount: 100_000,
        purpose: 'Medical',
      });
      const resumed = await service.getDraft(borrowerId, TENANT_ID, 'PL');
      expect(resumed).toMatchObject({ amount: 100_000, purpose: 'Medical' });
    });

    it('overwrites the previous draft in place rather than stacking a second one', async () => {
      await service.saveDraft(borrowerId, TENANT_ID, 'PL', { amount: 100_000 });
      await service.saveDraft(borrowerId, TENANT_ID, 'PL', { amount: 200_000 });
      const resumed = await service.getDraft(borrowerId, TENANT_ID, 'PL');
      expect(resumed?.amount).toBe(200_000);
      const row = await drafts.find({
        where: { tenantId: TENANT_ID, borrowerId, productCode: 'PL' },
      });
      expect(row).toHaveLength(1);
    });

    it('returns null when no draft exists', async () => {
      const resumed = await service.getDraft(borrowerId, TENANT_ID, 'PL');
      expect(resumed).toBeNull();
    });

    it('returns null for a draft past its 30-day expiry', async () => {
      await service.saveDraft(borrowerId, TENANT_ID, 'PL', { amount: 100_000 });
      await drafts.query(
        "UPDATE application_drafts SET updated_at = now() - interval '31 days' WHERE tenant_id = $1 AND borrower_id = $2 AND product_code = $3",
        [TENANT_ID, borrowerId, 'PL'],
      );
      const resumed = await service.getDraft(borrowerId, TENANT_ID, 'PL');
      expect(resumed).toBeNull();
    });

    it("never returns one borrower's draft for a different borrower's request", async () => {
      const other = await users.save(
        users.create({
          tenantId: TENANT_ID,
          email: 'draft-test-other-borrower@email.com',
          passwordHash: 'unused-in-this-test',
          appScope: 'borrower',
          role: 'borrower',
          name: 'Other Borrower',
        }),
      );
      try {
        await service.saveDraft(other.id, TENANT_ID, 'PL', { amount: 500_000 });
        const resumed = await service.getDraft(borrowerId, TENANT_ID, 'PL');
        expect(resumed).toBeNull();
      } finally {
        await drafts.query(
          'DELETE FROM application_drafts WHERE borrower_id = $1',
          [other.id],
        );
        await users.query('DELETE FROM users WHERE id = $1', [other.id]);
      }
    });
  });

  describe('submitting an application clears the matching draft', () => {
    afterEach(async () => {
      await drafts.query(
        'DELETE FROM application_drafts WHERE borrower_id = $1',
        [borrowerId],
      );
    });

    it('clears the matching draft on a successful submission', async () => {
      await service.saveDraft(borrowerId, TENANT_ID, 'PL', {
        amount: 100_000,
      });
      await service.create(user(), validDto());
      const resumed = await service.getDraft(borrowerId, TENANT_ID, 'PL');
      expect(resumed).toBeNull();
    });

    it('leaves the draft untouched when the submission is rejected', async () => {
      await service.saveDraft(borrowerId, TENANT_ID, 'PL', {
        amount: 100_000,
      });
      const result = await service.create(
        user(),
        validDto({ consentTerms: false }),
      );
      expect(result.ok).toBe(false);
      const resumed = await service.getDraft(borrowerId, TENANT_ID, 'PL');
      expect(resumed).toMatchObject({ amount: 100_000 });
    });
  });
});
