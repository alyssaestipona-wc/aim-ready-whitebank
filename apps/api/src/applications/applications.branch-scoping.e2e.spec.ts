import 'reflect-metadata';
import type { Server } from 'node:http';

import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import type { Repository } from 'typeorm';
import request from 'supertest';

import { AppModule } from '../app.module';
import { TokenService } from '../auth/token.service';
import { UserEntity } from '../users/user.entity';
import { ApplicationEntity } from './application.entity';

/**
 * Full-stack, live-HTTP proof that `branch`-role queue scoping
 * (`real-branch-scoped-queue`) actually engages through the real routes,
 * not just the service layer directly. A prior review found that
 * `applications.controller.ts`'s `list()`/`queueCounts()` built the
 * `SessionUser` passed into the service without `role`, so the whole
 * feature - including its fail-closed guard - silently never activated
 * through `GET /applications`/`GET /applications/queue-counts`, even
 * though the service-level integration tests (which construct
 * `SessionUser` by hand, role included) all passed. This test would have
 * caught that: it goes through the real HTTP route, the real guard, the
 * real controller, using the same session-token mechanism a real browser
 * session uses.
 */
describe('Branch-scoped queue (e2e)', () => {
  let app: INestApplication;
  let tokens: TokenService;
  let users: Repository<UserEntity>;
  let applications: Repository<ApplicationEntity>;
  const TENANT_ID = 'kalinaw';

  beforeAll(async () => {
    process.env.DB_NAME = process.env.DB_NAME ?? 'aimready_test';
    process.env.AUTH_JWT_SECRET = process.env.AUTH_JWT_SECRET ?? 'test-secret';
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleRef.createNestApplication();
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    );
    await app.init();
    tokens = moduleRef.get(TokenService);
    users = moduleRef.get(getRepositoryToken(UserEntity));
    applications = moduleRef.get(getRepositoryToken(ApplicationEntity));
    await cleanupFixtures();
  });

  afterAll(async () => {
    await cleanupFixtures();
    await app.close();
  });

  /**
   * Every fixture this file creates uses a `branch-e2e-...@kalinaw.test`
   * email (the numbered borrowers, plus the two fixed officer accounts) -
   * scoped by that prefix rather than a blanket delete, matching
   * `applications.service.integration.spec.ts`'s own documented
   * per-email cleanup convention (parallel workers, resilience to an
   * interrupted previous run). Runs both before (clean up a prior
   * interrupted run) and after (so a consecutive local rerun - no fresh
   * DB in between - doesn't see this file's own leftover rows either).
   */
  async function cleanupFixtures(): Promise<void> {
    const stale = await users.find({
      where: { tenantId: TENANT_ID },
    });
    const ids = stale
      .filter((u) => u.email.startsWith('branch-e2e-'))
      .map((u) => u.id);
    if (ids.length === 0) return;
    await applications
      .createQueryBuilder()
      .delete()
      .where('borrower_id IN (:...ids)', { ids })
      .execute();
    await users
      .createQueryBuilder()
      .delete()
      .where('id IN (:...ids)', { ids })
      .execute();
  }

  function sessionFor(sub: string, role: string) {
    return tokens.signSession({
      sub,
      tenantId: TENANT_ID,
      appScope: 'staff',
      role: role as never,
      email: `${sub}@email.com`,
    });
  }

  let borrowerCounter = 0;
  /** A real borrower row per application - `applications.borrower_id` has a real FK to `users`. */
  const realBorrower = () =>
    users.save(
      users.create({
        tenantId: TENANT_ID,
        email: `branch-e2e-borrower-${++borrowerCounter}@kalinaw.test`,
        passwordHash: 'x',
        appScope: 'borrower',
        role: 'borrower',
        name: `E2E Borrower ${borrowerCounter}`,
      }),
    );

  const openApp = async (over: Partial<ApplicationEntity> = {}) => {
    const borrower = await realBorrower();
    return applications.save(
      applications.create({
        tenantId: TENANT_ID,
        borrowerId: borrower.id,
        productCode: 'PL',
        amount: 10_000_000,
        tenor: 12,
        income: 3_000_000,
        obligations: 0,
        purpose: 'E2E branch scoping',
        stage: 'Review' as const,
        decision: { outcome: 'refer', grade: 'A' } as never,
        ...over,
      }),
    );
  };

  it('GET /applications?queue=mine and GET /applications/queue-counts are genuinely scoped to the caller’s own branch, through the real route', async () => {
    const branchUser = await users.save(
      users.create({
        tenantId: TENANT_ID,
        email: 'branch-e2e-scoping-test@kalinaw.test',
        passwordHash: 'x',
        appScope: 'staff',
        role: 'branch',
        name: 'E2E Branch Officer',
        branch: 'E2E Branch',
      }),
    );
    const ownBranchMine = await openApp({
      productCode: 'PL',
      assigneeId: branchUser.id,
      branch: 'E2E Branch',
    });
    await openApp({
      productCode: 'SL',
      assigneeId: branchUser.id,
      branch: 'Some Other Branch', // must not leak in, even with the same assignee
    });

    const token = sessionFor(branchUser.id, 'branch');

    const listRes = await request(app.getHttpServer() as Server)
      .get('/applications')
      .query({ queue: 'mine' })
      .set('Authorization', `Bearer ${token}`);
    expect(listRes.status).toBe(200);
    expect((listRes.body as Array<{ id: string }>).map((r) => r.id)).toEqual([
      ownBranchMine.id,
    ]);

    const countsRes = await request(app.getHttpServer() as Server)
      .get('/applications/queue-counts')
      .set('Authorization', `Bearer ${token}`);
    expect(countsRes.status).toBe(200);
    expect((countsRes.body as { mine: number }).mine).toBe(1);
  });

  it('fails closed through the real route too, for a branch-role account with no branch recorded', async () => {
    const unconfigured = await users.save(
      users.create({
        tenantId: TENANT_ID,
        email: 'branch-e2e-unconfigured-test@kalinaw.test',
        passwordHash: 'x',
        appScope: 'staff',
        role: 'branch',
        name: 'E2E Unconfigured Branch Officer',
        branch: null,
      }),
    );
    // A digital-channel (NULL-branch) application in the same tenant - the
    // bug this guards against would match it.
    await openApp({ productCode: 'SL' });

    const token = sessionFor(unconfigured.id, 'branch');

    const listRes = await request(app.getHttpServer() as Server)
      .get('/applications')
      .query({ queue: 'unassigned' })
      .set('Authorization', `Bearer ${token}`);
    expect(listRes.status).toBe(200);
    expect(listRes.body).toEqual([]);

    const countsRes = await request(app.getHttpServer() as Server)
      .get('/applications/queue-counts')
      .set('Authorization', `Bearer ${token}`);
    expect(countsRes.status).toBe(200);
    expect(countsRes.body).toEqual({
      mine: 0,
      team: 0,
      unassigned: 0,
      pastSla: 0,
      bankWideOpen: 0,
    });
  });
});
