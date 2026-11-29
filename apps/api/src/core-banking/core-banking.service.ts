import {
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { QueryFailedError, Repository } from 'typeorm';

import { disclosure, type AdapterMode, type Grade } from '@aim-ready/core';

import { GRADE_RATE, PRODUCTS, type ProductCode } from '../applications/policy';
import { TenantConfigService } from '../tenant-config/tenant-config.service';
import {
  resolveDisbursements,
  type ResolvedDisbursement,
} from './disbursement';
import { LoanAccountEntity } from './loan-account.entity';

const POSTGRES_UNIQUE_VIOLATION = '23505';

export type CreateLoanAccountInput = {
  tenantId: string;
  applicationId: string;
  borrowerId: string;
  productCode: ProductCode;
  principal: number;
  tenor: number;
  grade: Grade;
};

export type LoanAccount = {
  id: string;
  applicationId: string;
  loanNo: string;
  principal: number;
  tenor: number;
  grade: Grade;
  monthlyPayment: number;
  disbursements: ResolvedDisbursement[];
  status: 'Active';
  disbursedAt: string;
};

export type CreateLoanAccountResult =
  { ok: true; account: LoanAccount } | { ok: false; reason: string };

export type ScheduleRow = {
  period: number;
  payment: number;
  balance: number;
};

export type Transaction = {
  type: 'disbursement';
  amount: number;
  at: string;
  to: { type: 'borrower_account' | 'third_party'; ref: string; label: string };
};

/**
 * Simulates WhiteBank's core banking system (P2): the system of record for
 * a booked loan account. Lending never duplicates balance/schedule/
 * transaction data as its own source of truth - every read here is
 * recomputed live from the account's stored terms, not served from a
 * persisted copy. See design.md of `real-booking-and-disbursement`.
 */
@Injectable()
export class CoreBankingService {
  private readonly logger = new Logger(CoreBankingService.name);

  constructor(
    @InjectRepository(LoanAccountEntity)
    private readonly loanAccounts: Repository<LoanAccountEntity>,
    private readonly tenantConfig: TenantConfigService,
  ) {}

  /** This adapter's current mode - see `AdapterMode`. */
  get mode(): AdapterMode {
    return 'simulated';
  }

  /**
   * Idempotent per application: a retried call for an application that
   * already has an account returns the existing one rather than creating a
   * second (BKG-3's idempotency requirement, applied at the adapter's own
   * write, not only at the booking workflow's idempotency-key level).
   */
  async createAccount(
    input: CreateLoanAccountInput,
  ): Promise<CreateLoanAccountResult> {
    let existing: LoanAccountEntity | null;
    try {
      existing = await this.loanAccounts.findOne({
        where: { tenantId: input.tenantId, applicationId: input.applicationId },
      });
    } catch (err) {
      this.logger.error(
        'Loan account lookup failed: store unreachable',
        err as Error,
      );
      throw new ServiceUnavailableException('core_banking_service_unavailable');
    }
    if (existing) {
      return { ok: true, account: this.toLoanAccount(existing) };
    }

    let config: { coreBankingDown: boolean };
    try {
      config = await this.tenantConfig.get(input.tenantId);
    } catch (err) {
      this.logger.error(
        'Loan account creation failed: tenant config unreachable',
        err as Error,
      );
      throw new ServiceUnavailableException('core_banking_service_unavailable');
    }
    if (config.coreBankingDown) {
      return {
        ok: false,
        reason: 'Core banking is currently unavailable. Try again later.',
      };
    }

    const { monthlyPayment: payment } = disclosure({
      principal: input.principal,
      months: input.tenor,
      monthlyAddOnRatePct: GRADE_RATE[input.grade],
      feeRate: 0,
    });
    const row = this.loanAccounts.create({
      tenantId: input.tenantId,
      applicationId: input.applicationId,
      loanNo: `LN-${input.applicationId.slice(0, 8).toUpperCase()}`,
      principal: input.principal,
      tenor: input.tenor,
      grade: input.grade,
      monthlyPayment: payment,
      // Resolved entirely from the product's own configuration - never
      // caller-supplied, never presented as a verified real account.
      disbursements: resolveDisbursements(
        PRODUCTS[input.productCode].disbursement,
        input.principal,
        input.borrowerId,
      ),
      status: 'Active',
      disbursedAt: new Date(),
    });
    let saved: LoanAccountEntity;
    try {
      saved = await this.loanAccounts.save(row);
    } catch (err) {
      if (
        err instanceof QueryFailedError &&
        (err as QueryFailedError & { code?: string }).code ===
          POSTGRES_UNIQUE_VIOLATION
      ) {
        // Lost a race with a concurrent creation for the same application
        // (e.g. two checkers racing past the Pending-checker stage guard
        // before either's write lands) - re-read rather than fail; the
        // other request's account is just as valid as the one this request
        // would have created.
        const existing = await this.loanAccounts.findOne({
          where: {
            tenantId: input.tenantId,
            applicationId: input.applicationId,
          },
        });
        if (!existing) throw err;
        return { ok: true, account: this.toLoanAccount(existing) };
      }
      this.logger.error('Loan account creation failed', err as Error);
      throw new ServiceUnavailableException('core_banking_service_unavailable');
    }
    return { ok: true, account: this.toLoanAccount(saved) };
  }

  /**
   * BKG-1's pre-booking disbursement-account-verification checklist item.
   * Simulated, deterministic: confirms the adapter can currently resolve a
   * disbursement destination for this borrower - the same `SIM-<borrowerId>`
   * value `createAccount()` would derive for a `borrower_account`
   * destination - without creating an account. Fails exactly when the
   * tenant's `coreBankingDown` simulated outage flag is on, the same
   * condition `createAccount()` already checks,
   * so an outage is discoverable at submission time instead of only at the
   * checker step (BKG-4). Never presented as confirming a real account - see
   * design.md of `real-disbursement-account-verification`.
   */
  async verifyDisbursementAccount(
    tenantId: string,
    borrowerId: string,
  ): Promise<{ ok: true; accountRef: string } | { ok: false; reason: string }> {
    let config: { coreBankingDown: boolean };
    try {
      config = await this.tenantConfig.get(tenantId);
    } catch (err) {
      this.logger.error(
        'Disbursement account verification failed: tenant config unreachable',
        err as Error,
      );
      throw new ServiceUnavailableException('core_banking_service_unavailable');
    }
    if (config.coreBankingDown) {
      return {
        ok: false,
        reason: 'Core banking is currently unavailable. Try again later.',
      };
    }
    return { ok: true, accountRef: `SIM-${borrowerId}` };
  }

  async getAccount(
    tenantId: string,
    applicationId: string,
  ): Promise<LoanAccount> {
    const row = await this.findAccount(tenantId, applicationId);
    return this.toLoanAccount(row);
  }

  /**
   * BKG-4's reconciliation "duplicates detected" count - a real query
   * against this adapter's own account records, not a hardcoded literal.
   * `LoanAccountEntity`'s unique `(tenant_id, application_id)` index makes
   * this structurally always `0`; computing it still asserts that real
   * invariant rather than asserting a constant.
   */
  async duplicateCount(tenantId: string): Promise<number> {
    let rows: { count: string }[];
    try {
      rows = await this.loanAccounts
        .createQueryBuilder('a')
        .select('a.application_id', 'applicationId')
        .addSelect('COUNT(*)', 'count')
        .where('a.tenant_id = :tenantId', { tenantId })
        .groupBy('a.application_id')
        .having('COUNT(*) > 1')
        .getRawMany();
    } catch (err) {
      this.logger.error(
        'Duplicate-count read failed: store unreachable',
        err as Error,
      );
      throw new ServiceUnavailableException('core_banking_service_unavailable');
    }
    return rows.length;
  }

  /**
   * Straight-line principal amortization, same shape as the simulated
   * console's own `repaymentSchedule()` (`apps/web/src/mock/selectors.ts`) -
   * computed fresh from the account's stored terms every call, never read
   * from a persisted schedule.
   */
  async getSchedule(
    tenantId: string,
    applicationId: string,
  ): Promise<ScheduleRow[]> {
    const row = await this.findAccount(tenantId, applicationId);
    const { monthlyPayment: payment, lastPayment } = disclosure({
      principal: row.principal,
      months: row.tenor,
      monthlyAddOnRatePct: GRADE_RATE[row.grade],
      feeRate: 0,
    });
    const perPeriodPrincipal = row.principal / row.tenor;
    return Array.from({ length: row.tenor }, (_, i) => ({
      period: i + 1,
      payment: i === row.tenor - 1 ? lastPayment : payment,
      balance: Math.max(
        0,
        Math.round(row.principal - perPeriodPrincipal * (i + 1)),
      ),
    }));
  }

  /**
   * Phase 1 has no real repayment-posting module yet (out of scope - see
   * design.md's non-goals), so the only real transaction a freshly-booked
   * account has is its own disbursement.
   */
  async getTransactions(
    tenantId: string,
    applicationId: string,
  ): Promise<Transaction[]> {
    const row = await this.findAccount(tenantId, applicationId);
    return row.disbursements.map((d) => ({
      type: 'disbursement' as const,
      amount: d.amount,
      at: row.disbursedAt.toISOString(),
      to: { type: d.type, ref: d.ref, label: d.label },
    }));
  }

  private async findAccount(
    tenantId: string,
    applicationId: string,
  ): Promise<LoanAccountEntity> {
    let row: LoanAccountEntity | null;
    try {
      row = await this.loanAccounts.findOne({
        where: { tenantId, applicationId },
      });
    } catch (err) {
      this.logger.error(
        'Loan account read failed: store unreachable',
        err as Error,
      );
      throw new ServiceUnavailableException('core_banking_service_unavailable');
    }
    if (!row) {
      throw new NotFoundException(
        'No loan account exists for this application.',
      );
    }
    return row;
  }

  private toLoanAccount(row: LoanAccountEntity): LoanAccount {
    return {
      id: row.id,
      applicationId: row.applicationId,
      loanNo: row.loanNo,
      principal: row.principal,
      tenor: row.tenor,
      grade: row.grade,
      monthlyPayment: row.monthlyPayment,
      disbursements: row.disbursements,
      status: row.status,
      disbursedAt: row.disbursedAt.toISOString(),
    };
  }
}
