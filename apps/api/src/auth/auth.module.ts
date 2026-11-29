import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ThrottlerModule } from '@nestjs/throttler';

import { BorrowerProfileEntity } from '../applications/borrower-profile.entity';
import { UserEntity } from '../users/user.entity';
import { AuditLogModule } from '../audit-log/audit-log.module';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { TokenService } from './token.service';
import { PendingLoginStore } from './pending-login.store';
import { SessionRoleGuard } from './guards/session-role.guard';

@Module({
  imports: [
    TypeOrmModule.forFeature([UserEntity, BorrowerProfileEntity]),
    // Config only; `ThrottlerGuard` is applied per-route (login, verify-code
    // in auth.controller.ts), not globally - every other route is unaffected.
    ThrottlerModule.forRoot([{ ttl: 60_000, limit: 10 }]),
    AuditLogModule,
  ],
  controllers: [AuthController],
  providers: [
    AuthService,
    TokenService,
    PendingLoginStore,
    { provide: APP_GUARD, useClass: SessionRoleGuard },
  ],
  exports: [TokenService],
})
export class AuthModule {}
