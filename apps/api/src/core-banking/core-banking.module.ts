import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { LoanAccountEntity } from './loan-account.entity';
import { CoreBankingService } from './core-banking.service';
import { TenantConfigModule } from '../tenant-config/tenant-config.module';

@Module({
  imports: [TypeOrmModule.forFeature([LoanAccountEntity]), TenantConfigModule],
  providers: [CoreBankingService],
  exports: [CoreBankingService],
})
export class CoreBankingModule {}
