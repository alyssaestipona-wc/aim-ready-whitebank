import {
  BadRequestException,
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
  Query,
  Req,
  Res,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { memoryStorage } from 'multer';
import type { Response } from 'express';

import { DOCUMENT_SIZE_LIMIT_MB } from './policy';

import type { Disclosure } from '@aim-ready/core';
import type { CreateApplicationResponse } from '@aim-ready/contracts';

import type { RequestWithSession } from '../auth/guards/session-role.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import {
  ApplicationsService,
  type AcceptOfferResult,
  type AnalyzeBankStatementResult,
  type ApprovalsSummary,
  type ApplicationDraftFields,
  type ApprovePreviewResult,
  type BookingChecklistResult,
  type BookingExceptionItem,
  type BookingReconciliationView,
  type BorrowerApplicationListItem,
  type CheckBookingResult,
  type ConsentRecordView,
  type DecideApplicationResult,
  type LoanView,
  type PickApplicationResult,
  type QueueCounts,
  type RecommendApplicationResult,
  type RequestInfoResult,
  type ResendSignatureRequestResult,
  type ResolveInfoResult,
  type ReturnToOfficerResult,
  type SegregationOfDutiesView,
  type SignClosingDocumentsResult,
  type SigningQueueItem,
  type StaffApplicationDetail,
  type StaffApplicationListItem,
  type SubmitBookingResult,
  type UploadDocumentResult,
  type VerifyDocumentResult,
} from './applications.service';
import { CreateApplicationDto } from './dto/create-application.dto';
import { CreateBranchApplicationDto } from './dto/create-branch-application.dto';
import { CloseApplicationDto } from './dto/close-application.dto';
import { ListApplicationsDto } from './dto/list-applications.dto';
import { ListConsentRecordsDto } from './dto/list-consent-records.dto';
import { DecideApplicationDto } from './dto/decide-application.dto';
import { RequestInfoDto } from './dto/request-info.dto';
import { RecommendApplicationDto } from './dto/recommend-application.dto';
import { UploadDocumentDto } from './dto/upload-document.dto';
import { AnalyzeBankStatementDto } from './dto/analyze-bank-statement.dto';
import { AcceptOfferDto } from './dto/accept-offer.dto';
import { SignDocumentsDto } from './dto/sign-documents.dto';
import { SubmitBookingDto } from './dto/submit-booking.dto';
import { SaveApplicationDraftDto } from './dto/save-application-draft.dto';

const STAFF_ROLES = [
  'branch',
  'officer',
  'approver',
  'ops',
  'opssup',
  'risk',
  'compliance',
] as const;

@Controller('applications')
@Roles('borrower')
export class ApplicationsController {
  constructor(private readonly applications: ApplicationsService) {}

  @Post()
  @HttpCode(200)
  create(
    @Req() req: RequestWithSession,
    @Body() dto: CreateApplicationDto,
  ): Promise<CreateApplicationResponse> {
    const user = req.user!;
    return this.applications.create(
      { sub: user.sub, tenantId: user.tenantId },
      dto,
    );
  }

  @Patch('draft/:product')
  @HttpCode(200)
  async saveDraft(
    @Req() req: RequestWithSession,
    @Param('product') product: string,
    @Body() dto: SaveApplicationDraftDto,
  ): Promise<{ ok: true; draft: ApplicationDraftFields }> {
    const user = req.user!;
    const draft = await this.applications.saveDraft(
      user.sub,
      user.tenantId,
      product,
      dto,
    );
    return { ok: true, draft };
  }

  @Get('draft/:product')
  async getDraft(
    @Req() req: RequestWithSession,
    @Param('product') product: string,
  ): Promise<{ ok: true; draft: ApplicationDraftFields | null }> {
    const user = req.user!;
    const draft = await this.applications.getDraft(
      user.sub,
      user.tenantId,
      product,
    );
    return { ok: true, draft };
  }

  @Post('branch-assisted')
  @Roles('branch', 'officer')
  @HttpCode(200)
  createBranchAssisted(
    @Req() req: RequestWithSession,
    @Body() dto: CreateBranchApplicationDto,
  ): Promise<CreateApplicationResponse> {
    const user = req.user!;
    return this.applications.createBranchAssisted(
      {
        sub: user.sub,
        tenantId: user.tenantId,
        email: user.email,
        role: user.role,
      },
      dto,
    );
  }

  @Get()
  @Roles(...STAFF_ROLES)
  list(
    @Req() req: RequestWithSession,
    @Query() query: ListApplicationsDto,
  ): Promise<StaffApplicationListItem[]> {
    const user = req.user!;
    return this.applications.findAllForTenant(
      { sub: user.sub, tenantId: user.tenantId, role: user.role },
      query,
    );
  }

  // Declared before `GET /:id` for the same reason as `mine` below.
  @Get('queue-counts')
  @Roles(...STAFF_ROLES)
  queueCounts(@Req() req: RequestWithSession): Promise<QueueCounts> {
    const user = req.user!;
    return this.applications.queueCounts({
      sub: user.sub,
      tenantId: user.tenantId,
      role: user.role,
    });
  }

  // Declared before `GET /:id` so NestJS matches the literal "mine" segment
  // first - a route registered after a param route can still shadow it, but
  // a route registered before it always wins when both could match.
  @Get('mine')
  mine(@Req() req: RequestWithSession): Promise<BorrowerApplicationListItem[]> {
    const user = req.user!;
    return this.applications.findMineForBorrower({
      sub: user.sub,
      tenantId: user.tenantId,
    });
  }

  // Declared before `GET /:id` for the same reason as `mine` above.
  @Get('approvals-summary')
  @Roles('approver')
  approvalsSummary(@Req() req: RequestWithSession): Promise<ApprovalsSummary> {
    const user = req.user!;
    return this.applications.approvalsSummary({
      sub: user.sub,
      tenantId: user.tenantId,
    });
  }

  // Declared before `GET /:id` for the same reason as `mine` above.
  @Get('segregation-of-duties')
  @Roles('compliance')
  segregationOfDuties(
    @Req() req: RequestWithSession,
  ): Promise<SegregationOfDutiesView> {
    const user = req.user!;
    return this.applications.segregationOfDuties(user.tenantId);
  }

  // Declared before `GET /:id` for the same reason as `mine` above.
  @Get('booking-exceptions')
  @Roles('ops', 'opssup')
  bookingExceptions(
    @Req() req: RequestWithSession,
  ): Promise<BookingExceptionItem[]> {
    const user = req.user!;
    return this.applications.bookingExceptions(user.tenantId);
  }

  // Declared before `GET /:id` for the same reason as `mine` above.
  @Get('booking-reconciliation')
  @Roles('ops', 'opssup')
  bookingReconciliation(
    @Req() req: RequestWithSession,
  ): Promise<BookingReconciliationView> {
    const user = req.user!;
    return this.applications.bookingReconciliation(user.tenantId);
  }

  // Declared before `GET /:id` for the same reason as `mine` above.
  @Get('consent-records')
  @Roles('compliance')
  consentRecords(
    @Req() req: RequestWithSession,
    @Query() query: ListConsentRecordsDto,
  ): Promise<ConsentRecordView[]> {
    const user = req.user!;
    return this.applications.consentRecords(user.tenantId, {
      kind: query.kind,
      channel: query.channel,
      search: query.search,
    });
  }

  // Declared before `GET /:id` for the same reason as `mine` above.
  @Get('signing-queue')
  @Roles('ops', 'compliance')
  signingQueue(@Req() req: RequestWithSession): Promise<SigningQueueItem[]> {
    const user = req.user!;
    return this.applications.signingQueue(user.tenantId);
  }

  @Get(':id')
  @Roles(...STAFF_ROLES)
  detail(
    @Req() req: RequestWithSession,
    @Param('id') id: string,
  ): Promise<StaffApplicationDetail> {
    const user = req.user!;
    return this.applications.findOneForTenant(user.tenantId, id);
  }

  /**
   * WF-4's "Reveal" action for the government ID masked in `detail()`'s
   * `borrowerProfile.governmentIdMasked` - deliberately reuses the same
   * full staff-role set as `detail()` rather than narrowing it (see
   * ADR on this reuse-vs-narrow decision); every call is audit-logged.
   */
  @Get(':id/government-id')
  @Roles(...STAFF_ROLES)
  async governmentId(
    @Req() req: RequestWithSession,
    @Param('id') id: string,
  ): Promise<{ governmentId: string }> {
    const user = req.user!;
    const governmentId = await this.applications.revealGovernmentId(
      {
        sub: user.sub,
        tenantId: user.tenantId,
        email: user.email,
        role: user.role,
      },
      id,
    );
    return { governmentId };
  }

  @Patch(':id/decide')
  @Roles('approver')
  @HttpCode(200)
  decide(
    @Req() req: RequestWithSession,
    @Param('id') id: string,
    @Body() dto: DecideApplicationDto,
  ): Promise<DecideApplicationResult> {
    const user = req.user!;
    return this.applications.decide(
      {
        sub: user.sub,
        tenantId: user.tenantId,
        email: user.email,
        role: user.role,
      },
      id,
      dto,
    );
  }

  @Patch(':id/recommend')
  @Roles('officer')
  @HttpCode(200)
  recommend(
    @Req() req: RequestWithSession,
    @Param('id') id: string,
    @Body() dto: RecommendApplicationDto,
  ): Promise<RecommendApplicationResult> {
    const user = req.user!;
    return this.applications.recommend(
      { sub: user.sub, tenantId: user.tenantId },
      id,
      dto,
    );
  }

  @Patch(':id/return')
  @Roles('approver')
  @HttpCode(200)
  returnToOfficer(
    @Req() req: RequestWithSession,
    @Param('id') id: string,
  ): Promise<ReturnToOfficerResult> {
    const user = req.user!;
    return this.applications.returnToOfficer(
      { sub: user.sub, tenantId: user.tenantId },
      id,
    );
  }

  @Get(':id/approve-preview')
  @Roles('approver')
  approvePreview(
    @Req() req: RequestWithSession,
    @Param('id') id: string,
  ): Promise<ApprovePreviewResult> {
    const user = req.user!;
    return this.applications.previewApproval(
      { sub: user.sub, tenantId: user.tenantId },
      id,
    );
  }

  @Patch(':id/pick')
  @Roles('officer')
  @HttpCode(200)
  pick(
    @Req() req: RequestWithSession,
    @Param('id') id: string,
  ): Promise<PickApplicationResult> {
    const user = req.user!;
    return this.applications.pick(
      { sub: user.sub, tenantId: user.tenantId },
      id,
    );
  }

  @Patch(':id/request-info')
  @Roles('officer')
  @HttpCode(200)
  requestInfo(
    @Req() req: RequestWithSession,
    @Param('id') id: string,
    @Body() dto: RequestInfoDto,
  ): Promise<RequestInfoResult> {
    const user = req.user!;
    return this.applications.requestInfo(
      { sub: user.sub, tenantId: user.tenantId },
      id,
      dto,
    );
  }

  @Patch(':id/resolve-info')
  @Roles('officer')
  @HttpCode(200)
  resolveInfo(
    @Req() req: RequestWithSession,
    @Param('id') id: string,
  ): Promise<ResolveInfoResult> {
    const user = req.user!;
    return this.applications.resolveInfo(
      { sub: user.sub, tenantId: user.tenantId },
      id,
    );
  }

  @Patch(':id/close')
  @HttpCode(200)
  async close(
    @Req() req: RequestWithSession,
    @Param('id') id: string,
    @Body() dto: CloseApplicationDto,
  ): Promise<{ ok: true }> {
    const user = req.user!;
    await this.applications.close(
      { sub: user.sub, tenantId: user.tenantId },
      id,
      dto.stage,
    );
    return { ok: true };
  }

  @Post(':id/documents')
  @Roles('officer')
  @HttpCode(200)
  @UseInterceptors(
    FileInterceptor('file', {
      storage: memoryStorage(),
      limits: { fileSize: DOCUMENT_SIZE_LIMIT_MB * 1024 * 1024 },
    }),
  )
  uploadDocument(
    @Req() req: RequestWithSession,
    @Param('id') id: string,
    @Body() dto: UploadDocumentDto,
    @UploadedFile() file?: Express.Multer.File,
  ): Promise<UploadDocumentResult> {
    if (!file) throw new BadRequestException('No file was uploaded.');
    const user = req.user!;
    return this.applications.uploadDocument(
      { sub: user.sub, tenantId: user.tenantId },
      id,
      {
        itemId: dto.itemId,
        fileName: file.originalname,
        sizeBytes: file.size,
        mimeType: file.mimetype,
        buffer: file.buffer,
      },
    );
  }

  /**
   * Shared download for a checklist item's real stored file - staff in
   * the application's tenant, or the borrower who owns it (checked inside
   * `downloadDocument()`, since this one route serves both audiences).
   */
  @Get(':id/documents/:itemId/file')
  async downloadDocument(
    @Req() req: RequestWithSession,
    @Res() res: Response,
    @Param('id') id: string,
    @Param('itemId') itemId: string,
  ): Promise<void> {
    const user = req.user!;
    const file = await this.applications.downloadDocument(
      { sub: user.sub, tenantId: user.tenantId, role: user.role },
      id,
      itemId,
    );
    res.setHeader('Content-Type', file.mimeType);
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${encodeURIComponent(file.fileName)}"`,
    );
    res.send(file.buffer);
  }

  @Patch(':id/documents/:itemId/verify')
  @Roles('officer')
  @HttpCode(200)
  verifyDocument(
    @Req() req: RequestWithSession,
    @Param('id') id: string,
    @Param('itemId') itemId: string,
  ): Promise<VerifyDocumentResult> {
    const user = req.user!;
    return this.applications.verifyDocument(
      { sub: user.sub, tenantId: user.tenantId },
      id,
      itemId,
    );
  }

  @Post(':id/analyze-bank-statement')
  @Roles('officer')
  @HttpCode(200)
  @UseInterceptors(
    FileInterceptor('file', {
      storage: memoryStorage(),
      limits: { fileSize: DOCUMENT_SIZE_LIMIT_MB * 1024 * 1024 },
    }),
  )
  analyzeBankStatement(
    @Req() req: RequestWithSession,
    @Param('id') id: string,
    @Body() _dto: AnalyzeBankStatementDto,
    @UploadedFile() file?: Express.Multer.File,
  ): Promise<AnalyzeBankStatementResult> {
    if (!file) throw new BadRequestException('No file was uploaded.');
    const user = req.user!;
    return this.applications.analyzeBankStatement(
      { sub: user.sub, tenantId: user.tenantId },
      id,
      {
        fileName: file.originalname,
        sizeBytes: file.size,
        mimeType: file.mimetype,
        buffer: file.buffer,
      },
    );
  }

  @Get(':id/disclosure')
  disclosure(
    @Req() req: RequestWithSession,
    @Param('id') id: string,
  ): Promise<Disclosure> {
    const user = req.user!;
    return this.applications.disclosureForBorrower(
      { sub: user.sub, tenantId: user.tenantId },
      id,
    );
  }

  @Get(':id/loan')
  loan(
    @Req() req: RequestWithSession,
    @Param('id') id: string,
  ): Promise<LoanView> {
    const user = req.user!;
    return this.applications.loanForBorrower(
      { sub: user.sub, tenantId: user.tenantId },
      id,
    );
  }

  @Patch(':id/accept-offer')
  @HttpCode(200)
  acceptOffer(
    @Req() req: RequestWithSession,
    @Param('id') id: string,
    @Body() dto: AcceptOfferDto,
  ): Promise<AcceptOfferResult> {
    const user = req.user!;
    return this.applications.acceptOffer(
      { sub: user.sub, tenantId: user.tenantId },
      id,
      dto,
    );
  }

  @Patch(':id/sign-documents')
  @HttpCode(200)
  signDocuments(
    @Req() req: RequestWithSession,
    @Param('id') id: string,
    @Body() dto: SignDocumentsDto,
  ): Promise<SignClosingDocumentsResult> {
    const user = req.user!;
    return this.applications.signClosingDocuments(
      { sub: user.sub, tenantId: user.tenantId },
      id,
      dto,
    );
  }

  @Patch(':id/documents/:itemId/resend')
  @HttpCode(200)
  @Roles('ops')
  resendSignatureRequest(
    @Req() req: RequestWithSession,
    @Param('id') id: string,
    @Param('itemId') itemId: string,
  ): Promise<ResendSignatureRequestResult> {
    const user = req.user!;
    return this.applications.resendSignatureRequest(
      {
        sub: user.sub,
        tenantId: user.tenantId,
        email: user.email,
        role: user.role,
      },
      id,
      itemId,
    );
  }

  @Get(':id/booking-checklist')
  @Roles('ops', 'opssup')
  bookingChecklist(
    @Req() req: RequestWithSession,
    @Param('id') id: string,
  ): Promise<BookingChecklistResult> {
    const user = req.user!;
    return this.applications.bookingChecklist(
      { sub: user.sub, tenantId: user.tenantId },
      id,
    );
  }

  @Patch(':id/submit-booking')
  @Roles('ops')
  @HttpCode(200)
  submitBooking(
    @Req() req: RequestWithSession,
    @Param('id') id: string,
    @Body() dto: SubmitBookingDto,
  ): Promise<SubmitBookingResult> {
    const user = req.user!;
    return this.applications.submitBooking(
      {
        sub: user.sub,
        tenantId: user.tenantId,
        email: user.email,
        role: user.role,
      },
      id,
      dto,
    );
  }

  @Patch(':id/check-booking')
  @Roles('opssup')
  @HttpCode(200)
  checkBooking(
    @Req() req: RequestWithSession,
    @Param('id') id: string,
  ): Promise<CheckBookingResult> {
    const user = req.user!;
    return this.applications.checkBooking(
      {
        sub: user.sub,
        tenantId: user.tenantId,
        email: user.email,
        role: user.role,
      },
      id,
    );
  }
}
