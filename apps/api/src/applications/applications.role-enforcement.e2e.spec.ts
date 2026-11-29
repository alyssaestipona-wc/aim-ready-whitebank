import 'reflect-metadata';
import type { Server } from 'node:http';

import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';

import { AppModule } from '../app.module';
import { TokenService } from '../auth/token.service';
import { AuditLogService } from '../audit-log/audit-log.service';

/**
 * Full-stack, live-HTTP proof that `@Roles(...)` on these routes is real
 * backend enforcement, not just `applications.controller.spec.ts`'s
 * reflected-metadata check - a representative sample per PLT-10's own task
 * breakdown, not every endpoint in the codebase.
 */
describe('Applications role enforcement (e2e)', () => {
  let app: INestApplication;
  let tokens: TokenService;
  let auditLog: AuditLogService;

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
    auditLog = moduleRef.get(AuditLogService);
  });

  afterAll(async () => {
    await app.close();
  });

  function sessionFor(tenantId: string, role: string) {
    return tokens.signSession({
      sub: `role-enforcement-e2e-${role}`,
      tenantId,
      appScope: 'staff',
      role: role as never,
      email: `${role}@email.com`,
    });
  }

  const FAKE_ID = '00000000-0000-0000-0000-000000000000';

  it.each([
    ['GET', '/applications', 'borrower'],
    ['GET', `/applications/${FAKE_ID}`, 'borrower'],
    ['PATCH', `/applications/${FAKE_ID}/decide`, 'officer'],
    ['PATCH', `/applications/${FAKE_ID}/pick`, 'approver'],
    ['PATCH', `/applications/${FAKE_ID}/request-info`, 'approver'],
    ['PATCH', `/applications/${FAKE_ID}/resolve-info`, 'approver'],
    ['PATCH', `/applications/${FAKE_ID}/recommend`, 'approver'],
    ['PATCH', `/applications/${FAKE_ID}/return`, 'officer'],
    ['GET', '/applications/mine', 'officer'],
    ['GET', '/applications/approvals-summary', 'officer'],
    ['GET', `/applications/${FAKE_ID}/approve-preview`, 'officer'],
    ['GET', `/applications/${FAKE_ID}/disclosure`, 'officer'],
    ['GET', `/applications/${FAKE_ID}/loan`, 'officer'],
    ['GET', `/applications/${FAKE_ID}/government-id`, 'borrower'],
    ['POST', `/applications/${FAKE_ID}/documents`, 'approver'],
    ['PATCH', `/applications/${FAKE_ID}/documents/gov-id/verify`, 'approver'],
    ['GET', '/applications/segregation-of-duties', 'approver'],
    ['GET', '/applications/consent-records', 'approver'],
    ['GET', '/applications/booking-exceptions', 'approver'],
    ['GET', '/applications/booking-reconciliation', 'approver'],
    ['POST', `/applications/${FAKE_ID}/analyze-bank-statement`, 'approver'],
    ['PATCH', `/applications/${FAKE_ID}/accept-offer`, 'officer'],
    ['PATCH', `/applications/${FAKE_ID}/sign-documents`, 'officer'],
    ['POST', '/applications/branch-assisted', 'approver'],
    ['PATCH', `/applications/${FAKE_ID}/submit-booking`, 'opssup'],
    ['PATCH', `/applications/${FAKE_ID}/check-booking`, 'ops'],
    ['PATCH', '/applications/draft/PL', 'officer'],
    ['GET', '/applications/draft/PL', 'officer'],
  ])(
    '%s %s rejects a %s-role session with 401, and records the refusal',
    async (method, path, wrongRole) => {
      const tenantId = `role-enforcement-e2e-${Date.now()}-${wrongRole}-${method}`;
      const server = app.getHttpServer() as Server;
      const token = sessionFor(tenantId, wrongRole);

      const res = await (
        method === 'GET'
          ? request(server).get(path)
          : method === 'POST'
            ? request(server).post(path).send({})
            : request(server).patch(path).send({})
      ).set('Authorization', `Bearer ${token}`);

      expect(res.status).toBe(401);

      const entries = await auditLog.list(tenantId);
      expect(entries).toHaveLength(1);
      expect(entries[0]).toMatchObject({
        action: 'permission_denied',
        actorRole: wrongRole,
        reason: 'role_mismatch',
      });
      expect(entries[0].detail).toMatchObject({ method, path });
    },
  );

  /**
   * `/calculator/estimate` is deliberately the opposite case from every
   * row above: `@Public()` must let a request with no session at all
   * through the same `SessionRoleGuard` those rows prove rejects a
   * wrong-role session. Proves `CalculatorController`'s `@Public()` is
   * real backend behavior, not just `applications.controller.spec.ts`'s
   * reflected-metadata check.
   */
  it('POST /calculator/estimate succeeds with no Authorization header at all', async () => {
    const server = app.getHttpServer() as Server;

    const res = await request(server)
      .post('/calculator/estimate')
      .send({ product: 'PL', amount: 2000000, tenor: 12 });

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ ok: true });
    const body = res.body as { monthlyPayment: number };
    expect(body.monthlyPayment).toBeGreaterThan(0);
  });

  /**
   * Proves the global `ValidationPipe`'s `forbidNonWhitelisted` actually
   * applies to this `@Public()` route too - `@Public()` only skips the
   * auth guard, never the validation pipe, which is a global, not
   * per-route, concern.
   */
  it('POST /calculator/estimate rejects an extraneous field', async () => {
    const server = app.getHttpServer() as Server;

    const res = await request(server)
      .post('/calculator/estimate')
      .send({ product: 'PL', amount: 2000000, tenor: 12, extra: 'x' });

    expect(res.status).toBe(400);
  });
});
