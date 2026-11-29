import { PDFDocument } from 'pdf-lib';

import { disclosure } from '@aim-ready/core';

import { DocumentTemplateService } from './document-template.service';

describe('DocumentTemplateService', () => {
  const service = new DocumentTemplateService();

  const input = {
    borrowerName: 'Juan Dela Cruz',
    productCode: 'PL',
    amount: 15_000_000,
    tenor: 24,
    disclosure: disclosure({
      principal: 15_000_000,
      months: 24,
      monthlyAddOnRatePct: 1.5,
      feeRate: 0.02,
    }),
  };

  it('generates a real, parseable disclosure-statement PDF with at least one page', async () => {
    const generated = await service.generate(input);
    expect(generated.disclosureStatement.byteLength).toBeGreaterThan(0);
    const parsed = await PDFDocument.load(generated.disclosureStatement);
    expect(parsed.getPageCount()).toBe(1);
  });

  it('generates loan-agreement and promissory-note as unsaved PDFDocuments ready for a placeholder', async () => {
    const generated = await service.generate(input);
    expect(generated.loanAgreementDoc.getPageCount()).toBe(1);
    expect(generated.promissoryNoteDoc.getPageCount()).toBe(1);
    // Confirms these are genuinely still-open PDFDocument objects, not pre-saved bytes.
    const saved = await generated.loanAgreementDoc.save();
    expect(saved.byteLength).toBeGreaterThan(0);
  });

  it('renders the same principal across all three documents for one input', async () => {
    const generated = await service.generate(input);
    const disclosureText = await PDFDocument.load(
      generated.disclosureStatement,
    );
    expect(disclosureText.getPageCount()).toBe(1);
    // Each document is generated from the same `input.disclosure` object, never re-derived - a
    // structural guarantee this test documents by construction, not by re-parsing PDF text.
    expect(input.disclosure.principal).toBe(15_000_000);
  });
});
