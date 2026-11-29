import 'reflect-metadata';
import { NotFoundException } from '@nestjs/common';
import { DataSource, Repository } from 'typeorm';

import { PRODUCTS } from '../applications/policy';
import { TenantConfigEntity } from '../tenant-config/tenant-config.entity';
import { TenantConfigService } from '../tenant-config/tenant-config.service';
import { LoanAccountEntity } from './loan-account.entity';
import { CoreBankingService } from './core-banking.service';

/**
 * Touches TypeORM against the real local PostgreSQL `aimready_test`
 * database (per AGENTS.md's testing rule: no mocked repository for
 * TypeORM-touching tests). Requires `pnpm --filter api migration:run`
 * to have been run against that database at least once (seeds the
 * `kalinaw` tenant's row).
 */
describe('CoreBankingService (integration)', () => {
  let dataSource: DataSource;
  let loanAccountRepo: Repository<LoanAccountEntity>;
  let tenantConfigRepo: Repository<TenantConfigEntity>;
  let tenantConfig: TenantConfigService;
  let service: CoreBankingService;

  const TENANT_ID = 'kalinaw';
  const APPLICATION_ID = '88888888-8888-8888-8888-888888888888';
  const BORROWER_ID = '99999999-9999-9999-9999-999999999999';

  beforeAll(async () => {
    dataSource = new DataSource({
      type: 'postgres',
      host: process.env.DB_HOST ?? '127.0.0.1',
      port: Number(process.env.DB_PORT ?? 5432),
      username: process.env.DB_USERNAME ?? 'aimready',
      password: process.env.DB_PASSWORD ?? 'aimready_dev',
      database: process.env.DB_NAME ?? 'aimready_test',
      entities: [LoanAccountEntity, TenantConfigEntity],
      synchronize: false,
    });
    await dataSource.initialize();
    loanAccountRepo = dataSource.getRepository(LoanAccountEntity);
    tenantConfigRepo = dataSource.getRepository(TenantConfigEntity);
    tenantConfig = new TenantConfigService(tenantConfigRepo);
    service = new CoreBankingService(loanAccountRepo, tenantConfig);
  });

  afterAll(async () => {
    await dataSource.destroy();
  });

  beforeEach(async () => {
    await loanAccountRepo.query(
      'DELETE FROM loan_account WHERE application_id = $1',
      [APPLICATION_ID],
    );
    await tenantConfigRepo.update(
      { tenantId: TENANT_ID },
      { coreBankingDown: false },
    );
  });

  it('creates a loan account for a booked application', async () => {
    const result = await service.createAccount({
      tenantId: TENANT_ID,
      applicationId: APPLICATION_ID,
      borrowerId: BORROWER_ID,
      productCode: 'PL',
      principal: 15_000_000,
      tenor: 24,
      grade: 'A',
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected success');
    expect(result.account).toMatchObject({
      applicationId: APPLICATION_ID,
      principal: 15_000_000,
      tenor: 24,
      grade: 'A',
      status: 'Active',
      disbursements: [
        {
          type: 'borrower_account',
          ref: `SIM-${BORROWER_ID}`,
          label: 'your Kalinaw account',
          amount: 15_000_000,
        },
      ],
    });
    expect(result.account.monthlyPayment).toBeGreaterThan(0);
  });

  it('is idempotent: a retried creation for the same application returns the existing account', async () => {
    const first = await service.createAccount({
      tenantId: TENANT_ID,
      applicationId: APPLICATION_ID,
      borrowerId: BORROWER_ID,
      productCode: 'PL',
      principal: 15_000_000,
      tenor: 24,
      grade: 'A',
    });
    const second = await service.createAccount({
      tenantId: TENANT_ID,
      applicationId: APPLICATION_ID,
      borrowerId: BORROWER_ID,
      productCode: 'PL',
      principal: 15_000_000,
      tenor: 24,
      grade: 'A',
    });
    expect(first.ok && second.ok).toBe(true);
    if (!first.ok || !second.ok) throw new Error('expected success');
    expect(second.account.id).toBe(first.account.id);

    const rows = await loanAccountRepo.find({
      where: { tenantId: TENANT_ID, applicationId: APPLICATION_ID },
    });
    expect(rows).toHaveLength(1);
  });

  it('recovers from a concurrent-creation race at the database level (unique violation), returning the winner', async () => {
    // Simulates two concurrent createAccount() calls racing past the
    // idempotent pre-check before either write lands: a winner row is
    // inserted for real, but this call's own `findOne` pre-check is forced
    // to still report "not found" (as it legitimately would have, a moment
    // earlier in a true race), so its `save()` hits the real DB-level
    // unique index and must recover via a re-read, not throw.
    const winner = await loanAccountRepo.save(
      loanAccountRepo.create({
        tenantId: TENANT_ID,
        applicationId: APPLICATION_ID,
        loanNo: 'LN-RACEWINNER',
        principal: 15_000_000,
        tenor: 24,
        grade: 'A',
        monthlyPayment: 712_000,
        disbursements: [
          {
            type: 'borrower_account',
            ref: `SIM-${BORROWER_ID}`,
            label: 'your Kalinaw account',
            amount: 15_000_000,
          },
        ],
        status: 'Active',
        disbursedAt: new Date(),
      }),
    );
    // Only the first `findOne` (the idempotent pre-check) is forced to miss
    // the real winner row - the second (the catch block's own recovery
    // re-read) must see it for real, or this test would prove nothing.
    let findOneCalls = 0;
    const racingRepo = {
      findOne: (
        ...args: Parameters<Repository<LoanAccountEntity>['findOne']>
      ) => {
        findOneCalls += 1;
        return findOneCalls === 1
          ? Promise.resolve(null)
          : loanAccountRepo.findOne(...args);
      },
      create: (v: Partial<LoanAccountEntity>) => loanAccountRepo.create(v),
      save: (v: LoanAccountEntity) => loanAccountRepo.save(v),
    } as unknown as Repository<LoanAccountEntity>;
    const racingService = new CoreBankingService(racingRepo, tenantConfig);

    const result = await racingService.createAccount({
      tenantId: TENANT_ID,
      applicationId: APPLICATION_ID,
      borrowerId: BORROWER_ID,
      productCode: 'PL',
      principal: 15_000_000,
      tenor: 24,
      grade: 'A',
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected success');
    expect(result.account.id).toBe(winner.id);
    const rows = await loanAccountRepo.find({
      where: { tenantId: TENANT_ID, applicationId: APPLICATION_ID },
    });
    expect(rows).toHaveLength(1);
  });

  it('blocks creation while the simulated failure mode is enabled', async () => {
    await tenantConfigRepo.update(
      { tenantId: TENANT_ID },
      { coreBankingDown: true },
    );
    const result = await service.createAccount({
      tenantId: TENANT_ID,
      applicationId: APPLICATION_ID,
      borrowerId: BORROWER_ID,
      productCode: 'PL',
      principal: 15_000_000,
      tenor: 24,
      grade: 'A',
    });
    expect(result.ok).toBe(false);
    const rows = await loanAccountRepo.find({
      where: { tenantId: TENANT_ID, applicationId: APPLICATION_ID },
    });
    expect(rows).toHaveLength(0);
  });

  describe('verifyDisbursementAccount (BKG-1)', () => {
    it('succeeds and returns the same deterministic destination createAccount() would derive', async () => {
      const result = await service.verifyDisbursementAccount(
        TENANT_ID,
        BORROWER_ID,
      );
      expect(result).toEqual({ ok: true, accountRef: `SIM-${BORROWER_ID}` });
    });

    it('fails while the simulated failure mode is enabled, without creating an account', async () => {
      await tenantConfigRepo.update(
        { tenantId: TENANT_ID },
        { coreBankingDown: true },
      );
      const result = await service.verifyDisbursementAccount(
        TENANT_ID,
        BORROWER_ID,
      );
      expect(result.ok).toBe(false);
      const rows = await loanAccountRepo.find({
        where: { tenantId: TENANT_ID, applicationId: APPLICATION_ID },
      });
      expect(rows).toHaveLength(0);
    });
  });

  it('computes the same schedule on every read, never a persisted cache', async () => {
    await service.createAccount({
      tenantId: TENANT_ID,
      applicationId: APPLICATION_ID,
      borrowerId: BORROWER_ID,
      productCode: 'PL',
      principal: 15_000_000,
      tenor: 24,
      grade: 'A',
    });
    const first = await service.getSchedule(TENANT_ID, APPLICATION_ID);
    const second = await service.getSchedule(TENANT_ID, APPLICATION_ID);
    expect(first).toEqual(second);
    expect(first).toHaveLength(24);
    expect(first[0].balance).toBeLessThan(15_000_000);
    expect(first[23].balance).toBe(0);
  });

  it('refuses to read an account that does not exist', async () => {
    await expect(
      service.getAccount(TENANT_ID, APPLICATION_ID),
    ).rejects.toBeInstanceOf(NotFoundException);
    await expect(
      service.getSchedule(TENANT_ID, APPLICATION_ID),
    ).rejects.toBeInstanceOf(NotFoundException);
    await expect(
      service.getTransactions(TENANT_ID, APPLICATION_ID),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it('records the disbursement as the one real transaction on a freshly-booked account', async () => {
    await service.createAccount({
      tenantId: TENANT_ID,
      applicationId: APPLICATION_ID,
      borrowerId: BORROWER_ID,
      productCode: 'PL',
      principal: 15_000_000,
      tenor: 24,
      grade: 'A',
    });
    const transactions = await service.getTransactions(
      TENANT_ID,
      APPLICATION_ID,
    );
    expect(transactions).toHaveLength(1);
    expect(transactions[0]).toMatchObject({
      type: 'disbursement',
      amount: 15_000_000,
      to: { type: 'borrower_account', ref: `SIM-${BORROWER_ID}` },
    });
    expect(typeof transactions[0]?.at).toBe('string');
  });

  describe('disbursement-destination configuration (BKG-5)', () => {
    const originalDisbursement = PRODUCTS.PL.disbursement;

    afterEach(() => {
      PRODUCTS.PL.disbursement = originalDisbursement;
    });

    it('pays a product configured for a third-party destination, not the borrower', async () => {
      PRODUCTS.PL.disbursement = {
        mode: 'full',
        destination: {
          type: 'third_party',
          ref: 'ESCROW-ACME-01',
          label: 'ACME Developer Escrow',
        },
      };
      const result = await service.createAccount({
        tenantId: TENANT_ID,
        applicationId: APPLICATION_ID,
        borrowerId: BORROWER_ID,
        productCode: 'PL',
        principal: 15_000_000,
        tenor: 24,
        grade: 'A',
      });
      expect(result.ok).toBe(true);
      if (!result.ok) throw new Error('expected success');
      expect(result.account.disbursements).toEqual([
        {
          type: 'third_party',
          ref: 'ESCROW-ACME-01',
          label: 'ACME Developer Escrow',
          amount: 15_000_000,
        },
      ]);
    });

    it('splits a product configured to split, with one transaction per destination', async () => {
      PRODUCTS.PL.disbursement = {
        mode: 'split',
        splits: [
          { destination: { type: 'borrower_account' }, pct: 70 },
          {
            destination: {
              type: 'third_party',
              ref: 'ESCROW-ACME-01',
              label: 'ACME Developer Escrow',
            },
            pct: 30,
          },
        ],
      };
      const result = await service.createAccount({
        tenantId: TENANT_ID,
        applicationId: APPLICATION_ID,
        borrowerId: BORROWER_ID,
        productCode: 'PL',
        principal: 15_000_000,
        tenor: 24,
        grade: 'A',
      });
      expect(result.ok).toBe(true);
      if (!result.ok) throw new Error('expected success');
      expect(result.account.disbursements).toEqual([
        {
          type: 'borrower_account',
          ref: `SIM-${BORROWER_ID}`,
          label: 'your Kalinaw account',
          amount: 10_500_000,
        },
        {
          type: 'third_party',
          ref: 'ESCROW-ACME-01',
          label: 'ACME Developer Escrow',
          amount: 4_500_000,
        },
      ]);

      const transactions = await service.getTransactions(
        TENANT_ID,
        APPLICATION_ID,
      );
      expect(transactions).toHaveLength(2);
      expect(transactions[0]).toMatchObject({
        amount: 10_500_000,
        to: { type: 'borrower_account' },
      });
      expect(transactions[1]).toMatchObject({
        amount: 4_500_000,
        to: { type: 'third_party', ref: 'ESCROW-ACME-01' },
      });
    });
  });

  describe('adapter conformance (IH-5)', () => {
    it("declares a valid AdapterMode and currently reads 'simulated'", () => {
      expect(['simulated', 'sandbox', 'live']).toContain(service.mode);
      expect(service.mode).toBe('simulated');
    });
  });
});
