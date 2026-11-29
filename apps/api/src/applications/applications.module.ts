import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { ApplicationEntity } from './application.entity';
import { ApplicationDraftEntity } from './application-draft.entity';
import { ConsentEntity } from './consent.entity';
import { BorrowerProfileEntity } from './borrower-profile.entity';
import { ApplicationsController } from './applications.controller';
import { CalculatorController } from './calculator.controller';
import { ApplicationsService } from './applications.service';
import { DocumentStorageService } from './document-storage.service';
import { DocumentTemplateService } from './document-template.service';
import { DocumentSigningService } from './document-signing.service';
import { AuditLogModule } from '../audit-log/audit-log.module';
import { TenantConfigModule } from '../tenant-config/tenant-config.module';
import { CoreBankingModule } from '../core-banking/core-banking.module';
import { UserEntity } from '../users/user.entity';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      ApplicationEntity,
      ApplicationDraftEntity,
      ConsentEntity,
      BorrowerProfileEntity,
      UserEntity,
    ]),
    TenantConfigModule,
    AuditLogModule,
    CoreBankingModule,
  ],
  controllers: [ApplicationsController, CalculatorController],
  providers: [
    ApplicationsService,
    DocumentStorageService,
    DocumentTemplateService,
    DocumentSigningService,
  ],
})
export class ApplicationsModule {}
