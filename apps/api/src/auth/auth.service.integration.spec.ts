import 'reflect-metadata';
import * as bcrypt from 'bcryptjs';
import { ServiceUnavailableException } from '@nestjs/common';
import { DataSource, Repository } from 'typeorm';

import { BorrowerProfileEntity } from '../applications/borrower-profile.entity';
import { UserEntity } from '../users/user.entity';
import { AuthService } from './auth.service';
import { TokenService } from './token.service';
import { PendingLoginStore } from './pending-login.store';

/**
 * Touches TypeORM against the real local PostgreSQL `aimready_test`
 * database (per AGENTS.md's testing rule: no mocked repository for
 * TypeORM-touching tests). Requires `pnpm --filter api migration:run`
 * to have been run against that database at least once.
 */
describe('AuthService (integration)', () => {
  let dataSource: DataSource;
  let repo: Repository<UserEntity>;
  let profiles: Repository<BorrowerProfileEntity>;
  let service: AuthService;

  const TENANT_ID = 'kalinaw';
  const PASSWORD = 'kalinaw2026';

  beforeAll(async () => {
    process.env.AUTH_JWT_SECRET = 'test-secret';
    dataSource = new DataSource({
      type: 'postgres',
      host: process.env.DB_HOST ?? '127.0.0.1',
      port: Number(process.env.DB_PORT ?? 5432),
      username: process.env.DB_USERNAME ?? 'aimready',
      password: process.env.DB_PASSWORD ?? 'aimready_dev',
      database: process.env.DB_NAME ?? 'aimready_test',
      entities: [UserEntity, BorrowerProfileEntity],
      synchronize: false,
    });
    await dataSource.initialize();
    repo = dataSource.getRepository(UserEntity);
    profiles = dataSource.getRepository(BorrowerProfileEntity);
    service = new AuthService(
      repo,
      dataSource,
      new TokenService(),
      new PendingLoginStore(),
    );
  });

  afterAll(async () => {
    await dataSource.destroy();
  });

  beforeEach(async () => {
    // A scoped DELETE, not repo.clear()'s TRUNCATE: `users` is now
    // referenced by foreign keys (applications, consents, borrower_profiles,
    // added in real-application-intake), and Postgres refuses to TRUNCATE a
    // referenced table at all, even an empty one, without CASCADE. A plain,
    // unscoped DELETE FROM users would still be safe against those FKs (none
    // of this suite's three emails ever gets an application), but would
    // raze any row another test file's parallel Jest worker is using against
    // this same shared database at the same moment - scope to our own rows.
    await repo.query(
      "DELETE FROM users WHERE email IN ('juan.delacruz@email.com', 'approver@kalinawbank.ph', 'admin@kalinawbank.ph')",
    );
    const passwordHash = await bcrypt.hash(PASSWORD, 10);
    await repo.save([
      repo.create({
        tenantId: TENANT_ID,
        email: 'juan.delacruz@email.com',
        passwordHash,
        appScope: 'borrower',
        role: 'borrower',
        name: 'Juan Dela Cruz',
      }),
      repo.create({
        tenantId: TENANT_ID,
        email: 'approver@kalinawbank.ph',
        passwordHash,
        appScope: 'staff',
        role: 'approver',
        name: 'Teresa Lim',
      }),
      repo.create({
        tenantId: TENANT_ID,
        email: 'admin@kalinawbank.ph',
        passwordHash,
        appScope: 'admin',
        role: 'admin',
        name: 'Jonas Mercado',
      }),
    ]);
  });

  it('rejects an unknown email with the generic error', async () => {
    const result = await service.login({
      email: 'nobody@email.com',
      password: PASSWORD,
      appScope: 'borrower',
    });
    expect(result).toEqual({
      ok: false,
      error: 'Email or password is incorrect.',
    });
  });

  it('rejects a wrong password with the generic error', async () => {
    const result = await service.login({
      email: 'juan.delacruz@email.com',
      password: 'wrong',
      appScope: 'borrower',
    });
    expect(result).toEqual({
      ok: false,
      error: 'Email or password is incorrect.',
    });
  });

  it('issues a session immediately for a correct borrower login', async () => {
    const result = await service.login({
      email: 'juan.delacruz@email.com',
      password: PASSWORD,
      appScope: 'borrower',
    });
    expect(result.ok).toBe(true);
    if (result.ok && result.kind === 'session') {
      expect(result.role).toBe('borrower');
      expect(typeof result.token).toBe('string');
    } else {
      throw new Error('expected a session result');
    }
  });

  it('requires the code step for a correct staff login', async () => {
    const result = await service.login({
      email: 'approver@kalinawbank.ph',
      password: PASSWORD,
      appScope: 'staff',
    });
    expect(result.ok).toBe(true);
    if (result.ok && result.kind === 'code-required') {
      expect(result.devCode).toMatch(/^\d{6}$/);
    } else {
      throw new Error('expected a code-required result');
    }
  });

  it('refuses the tenant-administrator email on the staff path with a distinct message', async () => {
    const result = await service.login({
      email: 'admin@kalinawbank.ph',
      password: PASSWORD,
      appScope: 'staff',
    });
    expect(result).toEqual({
      ok: false,
      error: 'Tenant administrators sign in at the separate admin console.',
    });
  });

  it('issues a session after the correct code', async () => {
    const login = await service.login({
      email: 'approver@kalinawbank.ph',
      password: PASSWORD,
      appScope: 'staff',
    });
    if (!login.ok || login.kind !== 'code-required')
      throw new Error('expected a code-required result');
    if (!login.devCode) throw new Error('expected devCode outside production');
    const result = service.verifyCode({
      pendingToken: login.pendingToken,
      code: login.devCode,
    });
    expect(result.ok).toBe(true);
  });

  it('rejects an incorrect code', async () => {
    const login = await service.login({
      email: 'approver@kalinawbank.ph',
      password: PASSWORD,
      appScope: 'staff',
    });
    if (!login.ok || login.kind !== 'code-required')
      throw new Error('expected a code-required result');
    const wrongCode = login.devCode === '000000' ? '111111' : '000000';
    const result = service.verifyCode({
      pendingToken: login.pendingToken,
      code: wrongCode,
    });
    expect(result).toEqual({
      ok: false,
      error: 'That code is incorrect. Try again.',
    });
  });

  it('never embeds the verification code inside the pendingToken itself', async () => {
    const login = await service.login({
      email: 'approver@kalinawbank.ph',
      password: PASSWORD,
      appScope: 'staff',
    });
    if (!login.ok || login.kind !== 'code-required')
      throw new Error('expected a code-required result');
    if (!login.devCode) throw new Error('expected devCode outside production');
    const [, bodyB64] = login.pendingToken.split('.');
    const decoded = JSON.parse(
      Buffer.from(bodyB64, 'base64url').toString('utf8'),
    ) as Record<string, unknown>;
    expect(decoded).not.toHaveProperty('code');
    expect(JSON.stringify(decoded)).not.toContain(login.devCode);
  });

  it('locks out further attempts after too many incorrect codes, even the correct one', async () => {
    const login = await service.login({
      email: 'approver@kalinawbank.ph',
      password: PASSWORD,
      appScope: 'staff',
    });
    if (!login.ok || login.kind !== 'code-required')
      throw new Error('expected a code-required result');
    if (!login.devCode) throw new Error('expected devCode outside production');
    const wrongCode = login.devCode === '000000' ? '111111' : '000000';
    for (let i = 0; i < 5; i++) {
      service.verifyCode({ pendingToken: login.pendingToken, code: wrongCode });
    }
    const result = service.verifyCode({
      pendingToken: login.pendingToken,
      code: login.devCode,
    });
    expect(result).toEqual({
      ok: false,
      error: 'That code is incorrect. Try again.',
    });
  });

  it('rejects a code with no valid prior pending token', () => {
    const result = service.verifyCode({
      pendingToken: 'not-a-real-pending-token',
      code: '123456',
    });
    expect(result).toEqual({
      ok: false,
      error: 'That code is incorrect. Try again.',
    });
  });

  it('throws a distinct failure when the identity store is unreachable', async () => {
    const brokenRepo = {
      findOne: () => Promise.reject(new Error('connection refused')),
    } as unknown as Repository<UserEntity>;
    const brokenService = new AuthService(
      brokenRepo,
      dataSource,
      new TokenService(),
      new PendingLoginStore(),
    );
    await expect(
      brokenService.login({
        email: 'juan.delacruz@email.com',
        password: PASSWORD,
        appScope: 'borrower',
      }),
    ).rejects.toBeInstanceOf(ServiceUnavailableException);
  });

  describe('login with a null password (branch-provisioned customer)', () => {
    const EMAIL = 'branch-provisioned-no-password@email.com';

    beforeEach(async () => {
      await repo.query('DELETE FROM users WHERE email = $1', [EMAIL]);
      await repo.save(
        repo.create({
          tenantId: TENANT_ID,
          email: EMAIL,
          passwordHash: null,
          appScope: 'borrower',
          role: 'borrower',
          name: 'No Password Yet',
        }),
      );
    });

    afterAll(async () => {
      await repo.query('DELETE FROM users WHERE email = $1', [EMAIL]);
    });

    it('refuses any password with the generic error, never reaching bcrypt.compare', async () => {
      // A branch-provisioned account has no password yet (INT-2 - no
      // "claim your account" flow this round). An empty string would make
      // bcrypt.compare itself throw if the null-password guard weren't
      // checked first - this proves the guard runs before that call, not
      // just that some error comes back.
      const result = await service.login({
        email: EMAIL,
        password: '',
        appScope: 'borrower',
      });
      expect(result).toEqual({
        ok: false,
        error: 'Email or password is incorrect.',
      });
    });

    it('refuses even the password of another real account with the same hash content', async () => {
      const result = await service.login({
        email: EMAIL,
        password: PASSWORD,
        appScope: 'borrower',
      });
      expect(result).toEqual({
        ok: false,
        error: 'Email or password is incorrect.',
      });
    });
  });

  describe('register', () => {
    const emails: string[] = [];

    afterEach(async () => {
      while (emails.length) {
        const email = emails.pop()!;
        const row = await repo.findOne({
          where: { tenantId: TENANT_ID, email },
        });
        if (row) {
          await profiles.query(
            'DELETE FROM borrower_profiles WHERE user_id = $1',
            [row.id],
          );
          await repo.query('DELETE FROM users WHERE id = $1', [row.id]);
        }
      }
    });

    function uniqueEmail(tag: string): string {
      const email = `register-${tag}-${Date.now()}@email.com`;
      emails.push(email);
      return email;
    }

    it('creates a real borrower + profile and signs them in immediately', async () => {
      const email = uniqueEmail('happy');
      const result = await service.register({
        email,
        password: 'a-real-password',
        name: 'New Borrower',
        age: 30,
      });
      expect(result.ok).toBe(true);
      if (!result.ok) throw new Error('expected success');
      expect(result.kind).toBe('session');
      expect(result.email).toBe(email);
      expect(result.role).toBe('borrower');

      const user = await repo.findOne({
        where: { tenantId: TENANT_ID, email },
      });
      expect(user).not.toBeNull();
      expect(user?.appScope).toBe('borrower');

      const profile = await profiles.findOne({ where: { userId: user!.id } });
      expect(profile).toMatchObject({
        age: 30,
        bureau: 'Thin file',
        yearsAsCustomer: 0,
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
      });
      expect(profile?.governmentIdNumber).toMatch(/^\d{12}$/);

      // The new password round-trips through the real login path.
      const loginResult = await service.login({
        email,
        password: 'a-real-password',
        appScope: 'borrower',
      });
      expect(loginResult.ok).toBe(true);
    });

    it('rejects a duplicate email with a generic error, creating nothing', async () => {
      const email = uniqueEmail('dup');
      const first = await service.register({
        email,
        password: 'a-real-password',
        name: 'First',
        age: 25,
      });
      expect(first.ok).toBe(true);

      const second = await service.register({
        email,
        password: 'a-different-password',
        name: 'Second',
        age: 40,
      });
      expect(second).toEqual({
        ok: false,
        error: "That email can't be used. Try a different one.",
      });

      const rows = await repo.find({ where: { tenantId: TENANT_ID, email } });
      expect(rows).toHaveLength(1);
      expect(rows[0]?.name).toBe('First');
    });

    it('normalizes the email the same way login does', async () => {
      const email = uniqueEmail('case');
      await service.register({
        email: email.toUpperCase(),
        password: 'a-real-password',
        name: 'Case Test',
        age: 28,
      });
      const user = await repo.findOne({
        where: { tenantId: TENANT_ID, email },
      });
      expect(user).not.toBeNull();
    });

    it('throws a distinct failure when the identity store is unreachable', async () => {
      const brokenRepo = {
        findOne: () => Promise.reject(new Error('connection refused')),
      } as unknown as Repository<UserEntity>;
      const brokenService = new AuthService(
        brokenRepo,
        dataSource,
        new TokenService(),
        new PendingLoginStore(),
      );
      await expect(
        brokenService.register({
          email: 'nobody@email.com',
          password: 'a-real-password',
          name: 'Nobody',
          age: 30,
        }),
      ).rejects.toBeInstanceOf(ServiceUnavailableException);
    });
  });
});
