import { Injectable } from '@nestjs/common';
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';

import type { Disclosure } from '@aim-ready/core';
import { formatPeso } from '@aim-ready/core';

export type ClosingDocumentInput = {
  borrowerName: string;
  productCode: string;
  amount: number;
  tenor: number;
  disclosure: Disclosure;
};

export type GeneratedClosingDocuments = {
  /** Final bytes - the disclosure statement is acknowledged, never signed, so it needs no placeholder. */
  disclosureStatement: Buffer;
  /** Unsaved: the caller must add a signature placeholder (`DocumentSigningService.addPlaceholder()`) before the final save. */
  loanAgreementDoc: PDFDocument;
  promissoryNoteDoc: PDFDocument;
};

const PAGE_WIDTH = 612;
const PAGE_HEIGHT = 792;
const MARGIN = 56;

/**
 * Real PDF closing documents, generated from the case's own real figures -
 * closes the whole-app bug scan's "no real document template generation
 * anywhere" finding (DOC-4). Plain, legible, single-page layouts - a
 * functional MVP document, not a design exercise, matching this
 * codebase's "honest, not elaborate" simulated-adapter style elsewhere.
 *
 * `disclosure` is never recomputed here - the caller (`acceptOffer()`)
 * passes in the same `Disclosure` the real disclosure-preview screen
 * (DOC-5) already shows, so the generated PDF's numbers can never drift
 * from what the borrower already saw on screen.
 *
 * `₱` is outside WinAnsi, the only encoding `pdf-lib`'s standard fonts
 * support - every money figure is rendered as "PHP ..." in these PDFs
 * instead of reusing `formatPeso()`'s own `₱` sign.
 */
@Injectable()
export class DocumentTemplateService {
  async generate(
    input: ClosingDocumentInput,
  ): Promise<GeneratedClosingDocuments> {
    const disclosureStatementDoc = await this.buildDoc(
      'Truth in Lending Disclosure Statement',
      input,
      [
        `Borrower: ${input.borrowerName}`,
        `Product: ${input.productCode}`,
        `Amount financed: ${php(input.disclosure.principal)}`,
        `Term: ${input.disclosure.months} months`,
        `Monthly payment: ${php(input.disclosure.monthlyPayment)}`,
        `Final payment: ${php(input.disclosure.lastPayment)}`,
        `Processing fee: ${php(input.disclosure.fee)}`,
        `Net proceeds: ${php(input.disclosure.netProceeds)}`,
        `Total of payments: ${php(input.disclosure.totalOfPayments)}`,
        `Finance charge: ${php(input.disclosure.financeCharge)}`,
        `Effective interest rate: ${input.disclosure.effectiveRatePct.toFixed(2)}%`,
      ],
    );
    const disclosureStatement = Buffer.from(
      await disclosureStatementDoc.save(),
    );

    const loanAgreementDoc = await this.buildDoc('Loan Agreement', input, [
      `This agreement is entered into by ${input.borrowerName} ("the Borrower")`,
      `and the Bank, for a ${input.productCode} loan of ${php(input.disclosure.principal)}`,
      `repayable over ${input.disclosure.months} months at a monthly payment of`,
      `${php(input.disclosure.monthlyPayment)} (final payment ${php(input.disclosure.lastPayment)}).`,
      '',
      `Net proceeds to be released: ${php(input.disclosure.netProceeds)}`,
      `Effective interest rate: ${input.disclosure.effectiveRatePct.toFixed(2)}%`,
      '',
      'By signing this agreement, the Borrower accepts these terms in full.',
    ]);

    const promissoryNoteDoc = await this.buildDoc('Promissory Note', input, [
      `For value received, ${input.borrowerName} promises to pay to the`,
      `order of the Bank the principal sum of ${php(input.disclosure.principal)}, with`,
      `interest, in ${input.disclosure.months} equal monthly installments of`,
      `${php(input.disclosure.monthlyPayment)} each, the final installment being`,
      `${php(input.disclosure.lastPayment)}, until the total of ${php(input.disclosure.totalOfPayments)}`,
      'is paid in full.',
    ]);

    return { disclosureStatement, loanAgreementDoc, promissoryNoteDoc };
  }

  private async buildDoc(
    title: string,
    input: ClosingDocumentInput,
    lines: string[],
  ): Promise<PDFDocument> {
    const doc = await PDFDocument.create();
    const page = doc.addPage([PAGE_WIDTH, PAGE_HEIGHT]);
    const font = await doc.embedFont(StandardFonts.Helvetica);
    const boldFont = await doc.embedFont(StandardFonts.HelveticaBold);

    let y = PAGE_HEIGHT - MARGIN;
    page.drawText(title, {
      x: MARGIN,
      y,
      size: 18,
      font: boldFont,
      color: rgb(0, 0, 0),
    });
    y -= 28;
    page.drawText(
      `Product: ${input.productCode}  |  Amount: ${php(input.amount)}  |  Tenor: ${input.tenor} months`,
      {
        x: MARGIN,
        y,
        size: 10,
        font,
        color: rgb(0.35, 0.35, 0.35),
      },
    );
    y -= 36;

    for (const line of lines) {
      if (y < MARGIN) break;
      page.drawText(line, {
        x: MARGIN,
        y,
        size: 11,
        font,
        color: rgb(0, 0, 0),
      });
      y -= 18;
    }

    return doc;
  }
}

function php(centavos: number): string {
  return formatPeso(centavos).replace('₱', 'PHP ');
}
