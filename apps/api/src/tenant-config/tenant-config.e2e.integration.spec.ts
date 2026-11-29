import 'reflect-metadata';
import type { Server } from 'node:http';

import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';

import { AppModule } from '../app.module';
import { TokenService } from '../auth/token.service';

/**
 * Full-stack, live-HTTP proof that `@Roles('admin')` on `GET /tenant-config`
 * is real backend enforcement, matching the established pattern (e.g.
 * `applications.role-enforcement.e2e.spec.ts`).
 */
describe('Tenant config role enforcement (e2e)', () => {
  let app: INestApplication;
  let tokens: TokenService;

  beforeAll(async () => {
    process.env.DB_NAME = process.env.DB_NAME ?? 'aimready_test';
    process.env.AUTH_JWT_SECRET = process.env.AUTH_JWT_SECRET ?? 'test-secret';
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleRef.createNestApplication();
    // This test harness (like every e2e spec in this codebase) does not run
    // `main.ts`'s own `bootstrap()`, so the real app's global ValidationPipe
    // is never applied unless wired up here too - needed for the DTO
    // validation test below to exercise real input validation, not just
    // route-level RBAC.
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    );
    await app.init();
    tokens = moduleRef.get(TokenService);
  });

  afterAll(async () => {
    await app.close();
  });

  function sessionFor(role: string, appScope: 'admin' | 'staff' = 'admin') {
    return tokens.signSession({
      sub: `tenant-config-e2e-${role}`,
      tenantId: 'kalinaw',
      appScope,
      role: role as never,
      email: `${role}@email.com`,
    });
  }

  it('refuses a non-admin role with 401', async () => {
    const server = app.getHttpServer() as Server;
    const res = await request(server)
      .get('/tenant-config')
      .set('Authorization', `Bearer ${sessionFor('officer')}`);
    expect(res.status).toBe(401);
  });

  it('lets the admin role read the tenant config', async () => {
    const server = app.getHttpServer() as Server;
    const res = await request(server)
      .get('/tenant-config')
      .set('Authorization', `Bearer ${sessionFor('admin')}`);
    expect(res.status).toBe(200);
    const body = res.body as {
      killSwitch: boolean;
      bureauDown: boolean;
      coreBankingDown: boolean;
    };
    expect(typeof body.killSwitch).toBe('boolean');
    expect(typeof body.bureauDown).toBe('boolean');
    expect(typeof body.coreBankingDown).toBe('boolean');
  });

  it.each(['approver', 'risk', 'compliance'])(
    'lets the %s staff role read the approval authority',
    async (role) => {
      const server = app.getHttpServer() as Server;
      const res = await request(server)
        .get('/tenant-config/approval-authority')
        .set('Authorization', `Bearer ${sessionFor(role, 'staff')}`);
      expect(res.status).toBe(200);
      const body = res.body as {
        approverAmountLimit: number;
        approverGrades: string[];
      };
      expect(typeof body.approverAmountLimit).toBe('number');
      expect(Array.isArray(body.approverGrades)).toBe(true);
      expect(body).not.toHaveProperty('killSwitch');
    },
  );

  it('refuses a non-permitted staff role on the approval-authority endpoint', async () => {
    const server = app.getHttpServer() as Server;
    const res = await request(server)
      .get('/tenant-config/approval-authority')
      .set('Authorization', `Bearer ${sessionFor('officer', 'staff')}`);
    expect(res.status).toBe(401);
  });

  it('refuses the admin role on the approval-authority endpoint (approver/risk/compliance only)', async () => {
    const server = app.getHttpServer() as Server;
    const res = await request(server)
      .get('/tenant-config/approval-authority')
      .set('Authorization', `Bearer ${sessionFor('admin')}`);
    expect(res.status).toBe(401);
  });

  it.each(['officer', 'approver', 'risk', 'compliance'])(
    'lets the %s staff role read the real decisioning status (DEC-7)',
    async (role) => {
      const server = app.getHttpServer() as Server;
      const res = await request(server)
        .get('/tenant-config/decisioning-status')
        .set('Authorization', `Bearer ${sessionFor(role, 'staff')}`);
      expect(res.status).toBe(200);
      const body = res.body as { killSwitch: boolean; bureauDown: boolean };
      expect(typeof body.killSwitch).toBe('boolean');
      expect(typeof body.bureauDown).toBe('boolean');
      expect(body).not.toHaveProperty('approverAmountLimit');
    },
  );

  it('refuses a non-permitted staff role on the decisioning-status endpoint', async () => {
    const server = app.getHttpServer() as Server;
    const res = await request(server)
      .get('/tenant-config/decisioning-status')
      .set('Authorization', `Bearer ${sessionFor('branch', 'staff')}`);
    expect(res.status).toBe(401);
  });

  it('refuses the admin role on the decisioning-status endpoint (staff only)', async () => {
    const server = app.getHttpServer() as Server;
    const res = await request(server)
      .get('/tenant-config/decisioning-status')
      .set('Authorization', `Bearer ${sessionFor('admin')}`);
    expect(res.status).toBe(401);
  });

  it('rejects a non-array approverGrades with a 400, not a 500', async () => {
    const server = app.getHttpServer() as Server;
    const res = await request(server)
      .patch('/tenant-config')
      .set('Authorization', `Bearer ${sessionFor('admin')}`)
      .send({ approverGrades: 'A' });
    expect(res.status).toBe(400);
  });
});
