import {
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import * as bcrypt from 'bcryptjs';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, QueryFailedError, Repository } from 'typeorm';
import {
  simulateGovernmentIdNumber,
  simulateNewBorrowerProfile,
} from '@aim-ready/core';

import type { LoginResponse, RegisterResponse } from '@aim-ready/contracts';

import { BorrowerProfileEntity } from '../applications/borrower-profile.entity';
import { UserEntity } from '../users/user.entity';
import { TokenService } from './token.service';
import type { LoginDto } from './dto/login.dto';
import type { RegisterDto } from './dto/register.dto';

const GENERIC_ERROR = 'Email or password is incorrect.';
const ADMIN_REFUSED_ON_STAFF_PATH =
  'Tenant administrators sign in at the separate admin console.';
const REGISTER_ERROR = "That email can't be used. Try a different one.";
const POSTGRES_UNIQUE_VIOLATION = '23505';
const PASSWORD_HASH_ROUNDS = 10;

const TENANT_ID = 'kalinaw';

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    @InjectRepository(UserEntity)
    private readonly users: Repository<UserEntity>,
    private readonly dataSource: DataSource,
    private readonly tokens: TokenService,
  ) {}

  async login(dto: LoginDto): Promise<LoginResponse> {
    let user: UserEntity | null;
    try {
      user = await this.users.findOne({
        where: { tenantId: TENANT_ID, email: dto.email.trim().toLowerCase() },
      });
    } catch (err) {
      this.logger.error(
        'Login failed: identity store unreachable',
        err as Error,
      );
      throw new ServiceUnavailableException('identity_service_unavailable');
    }

    if (!user) return { ok: false, error: GENERIC_ERROR };

    // The seeded tenant-administrator account is refused here with a
    // distinct, scope-specific message, before any password check - matching
    // the existing mock behaviour this replaces.
    if (dto.appScope === 'staff' && user.appScope === 'admin')
      return { ok: false, error: ADMIN_REFUSED_ON_STAFF_PATH };

    if (user.appScope !== dto.appScope)
      return { ok: false, error: GENERIC_ERROR };

    // A null hash means a branch officer provisioned this borrower and they
    // haven't set a password yet (see `createBranchAssisted()`) - refuse
    // before ever reaching bcrypt, never compare against a placeholder.
    if (!user.passwordHash) return { ok: false, error: GENERIC_ERROR };
    const passwordOk = await bcrypt.compare(dto.password, user.passwordHash);
    if (!passwordOk) return { ok: false, error: GENERIC_ERROR };

    // Every scope (borrower, staff, admin) gets a session in one step on
    // correct credentials - the staff/admin six-digit verification-code
    // step this used to require has been removed.
    const token = this.tokens.signSession({
      sub: user.id,
      tenantId: user.tenantId,
      appScope: user.appScope,
      role: user.role,
      email: user.email,
    });
    return {
      ok: true,
      kind: 'session',
      token,
      role: user.role,
      email: user.email,
    };
  }

  /**
   * Self-service borrower registration - the digital channel's own sign-up.
   * Creates a real `UserEntity` (borrower) and a `BorrowerProfileEntity` in
   * one transaction (AGENTS.md: more than one write needs a transaction).
   * `age` is the only self-reported decisioning input; the rest come from
   * `simulateNewBorrowerProfile()` - a simulated eKYC/bureau/AML stand-in,
   * not user input (see that function's own doc comment). Issues a session
   * immediately on success, the same one-step shape a borrower login gives.
   */
  async register(dto: RegisterDto): Promise<RegisterResponse> {
    const email = dto.email.trim().toLowerCase();
    try {
      const existing = await this.users.findOne({
        where: { tenantId: TENANT_ID, email },
      });
      if (existing) return { ok: false, error: REGISTER_ERROR };

      const passwordHash = await bcrypt.hash(
        dto.password,
        PASSWORD_HASH_ROUNDS,
      );
      const profile = simulateNewBorrowerProfile();

      const user = await this.dataSource.transaction(async (manager) => {
        const saved = await manager.save(
          UserEntity,
          manager.create(UserEntity, {
            tenantId: TENANT_ID,
            email,
            passwordHash,
            appScope: 'borrower',
            role: 'borrower',
            name: dto.name.trim(),
          }),
        );
        await manager.save(
          BorrowerProfileEntity,
          manager.create(BorrowerProfileEntity, {
            userId: saved.id,
            tenantId: TENANT_ID,
            age: dto.age,
            bureau: profile.bureau,
            yearsAsCustomer: 0,
            stable: profile.stable,
            sanctions: profile.sanctions,
            defaulted: profile.defaulted,
            bureauScore: profile.bureauScore,
            tradeLines: profile.tradeLines,
            utilisationPct: profile.utilisationPct,
            delinquencies: profile.delinquencies,
            depositBalance: profile.depositBalance,
            monthlyInflows: profile.monthlyInflows,
            existingLoans: profile.existingLoans,
            governmentIdNumber: simulateGovernmentIdNumber(saved.id),
          }),
        );
        return saved;
      });

      const token = this.tokens.signSession({
        sub: user.id,
        tenantId: user.tenantId,
        appScope: user.appScope,
        role: user.role,
        email: user.email,
      });
      return { ok: true, kind: 'session', token, role: user.role, email };
    } catch (err) {
      if (
        err instanceof QueryFailedError &&
        (err as QueryFailedError & { code?: string }).code ===
          POSTGRES_UNIQUE_VIOLATION
      ) {
        return { ok: false, error: REGISTER_ERROR };
      }
      this.logger.error(
        'Registration failed: identity store unreachable',
        err as Error,
      );
      throw new ServiceUnavailableException('identity_service_unavailable');
    }
  }
}
