import { Injectable } from '@nestjs/common';
import * as forge from 'node-forge';
import type { PDFDocument } from 'pdf-lib';
import { pdflibAddPlaceholder } from '@signpdf/placeholder-pdf-lib';
import { P12Signer } from '@signpdf/signer-p12';
import signpdf from '@signpdf/signpdf';

/**
 * Not a secret: this certificate is self-signed and demo-grade only (see
 * ADR-0012) - the passphrase protects nothing beyond who can re-derive
 * the same in-memory bundle, which no attacker needs to do since the
 * certificate carries no real trust anyway.
 */
const DEMO_CERT_PASSPHRASE = 'whitebank-lending-demo-signing-cert';

/**
 * Real cryptographic signing of closing-document PDFs - closes half of
 * the whole-app bug scan's "no real document generation" finding (DOC-4).
 * Uses the maintained `@signpdf/*` family (signpdf/signer-p12/
 * placeholder-pdf-lib), not the deprecated `node-signpdf` package they
 * replaced - see design.md.
 *
 * The signing certificate is self-signed - generated once per process via
 * `node-forge` and cached in memory, same single-instance rationale as
 * `PendingLoginStore`/`DocumentStorageService` (see ADR-0012). It is
 * explicitly demo-grade and swappable for a real bank-issued certificate
 * in production; nothing in this build claims it is anything else. The
 * signature it produces is still a genuine, independently verifiable
 * cryptographic signature against that certificate - what's simulated is
 * the certificate's trust chain, not the signing operation itself.
 */
@Injectable()
export class DocumentSigningService {
  private p12: Buffer | null = null;

  /**
   * Adds an (unsigned) signature placeholder to a closing-document PDF at
   * generation time - this must happen before the PDF's final byte layout
   * is fixed; a PDF saved without this placeholder can never be signed
   * afterwards. Returns the placeholder-bearing bytes, ready to be stored
   * as the item's initial "Sent for signature" file and later passed to
   * `sign()`.
   */
  async addPlaceholder(doc: PDFDocument): Promise<Buffer> {
    pdflibAddPlaceholder({
      pdfDoc: doc,
      reason: 'Loan closing-document signature',
      contactInfo: 'lending@kalinawbank.ph',
      name: 'WhiteBank Lending (self-signed, demo)',
      location: 'Philippines',
    });
    const bytes = await doc.save({ useObjectStreams: false });
    return Buffer.from(bytes);
  }

  /** Applies a real signature to a PDF that already carries a placeholder (from `addPlaceholder()`). */
  async sign(pdfWithPlaceholder: Buffer, signerName: string): Promise<Buffer> {
    const signer = new P12Signer(this.certificate(), {
      passphrase: DEMO_CERT_PASSPHRASE,
    });
    void signerName; // the signer's typed name is validated by the caller; the certificate identifies the bank's own signing key, not the borrower
    return signpdf.sign(pdfWithPlaceholder, signer);
  }

  private certificate(): Buffer {
    if (!this.p12) this.p12 = generateSelfSignedP12();
    return this.p12;
  }
}

function generateSelfSignedP12(): Buffer {
  const keys = forge.pki.rsa.generateKeyPair(2048);
  const cert = forge.pki.createCertificate();
  cert.publicKey = keys.publicKey;
  cert.serialNumber = '01';
  cert.validity.notBefore = new Date();
  cert.validity.notAfter = new Date();
  cert.validity.notAfter.setFullYear(
    cert.validity.notBefore.getFullYear() + 10,
  );
  const attrs = [
    { name: 'commonName', value: 'WhiteBank Lending (self-signed, demo)' },
    { name: 'organizationName', value: 'WhiteBank Lending' },
    { name: 'countryName', value: 'PH' },
  ];
  cert.setSubject(attrs);
  cert.setIssuer(attrs);
  cert.sign(keys.privateKey, forge.md.sha256.create());

  const p12Asn1 = forge.pkcs12.toPkcs12Asn1(
    keys.privateKey,
    [cert],
    DEMO_CERT_PASSPHRASE,
    {
      algorithm: '3des',
    },
  );
  const p12Der = forge.asn1.toDer(p12Asn1).getBytes();
  return Buffer.from(p12Der, 'binary');
}
