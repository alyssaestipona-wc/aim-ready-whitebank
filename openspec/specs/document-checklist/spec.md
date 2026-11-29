# Document Checklist Specification

## Purpose

Tracks, per application, which required documents have been received and verified - the real checklist every later document-dependent story (bank-statement analysis, collateral appraisal, closing documents) builds on.

## Requirements

### Requirement: A per-application document checklist is seeded from the product and applicant type
Every real application SHALL have a document checklist: a Government ID item always, plus an income-proof item (Payslip for a borrower with a stable income history, Business permit otherwise). Each intake item SHALL report its own status: Missing, Received, or Verified. Once the borrower has accepted their offer, the checklist also includes the application's closing-document items, each reporting Sent for signature, Signed, or Acknowledged.

#### Scenario: Checklist reflects the borrower's own applicant type
- **GIVEN** a real application for a borrower with a stable income history
- **WHEN** staff view its document checklist
- **THEN** the income-proof item is labelled "Payslip", not "Business permit"

#### Scenario: An unuploaded item shows Missing
- **GIVEN** a real application with no documents uploaded yet
- **WHEN** staff view its document checklist
- **THEN** every intake item shows status Missing

#### Scenario: Closing-document items appear only once the offer is accepted
- **GIVEN** a real application not yet in `Documentation` or `Booking` stage
- **WHEN** staff view its document checklist
- **THEN** no closing-document item is shown for it

### Requirement: An officer can upload a document against a checklist item
An officer SHALL be able to upload a document for one of the application's own checklist items while the application is in an open stage. The upload SHALL be rejected, naming the accepted types, if the file type is not PDF, JPG, or PNG. The upload SHALL be rejected, stating the size limit and the file's actual size, if it exceeds the configured limit. An accepted upload SHALL be scanned before being marked Received. The upload's real file bytes SHALL be stored, retrievable later by an authorized viewer - not metadata alone.

#### Scenario: A PDF within the size limit is accepted
- **GIVEN** an officer uploading a document for a Missing checklist item
- **WHEN** they upload a PDF within the size limit
- **THEN** the item's status becomes Received

#### Scenario: An unsupported file type is rejected
- **GIVEN** an officer uploading a document
- **WHEN** the file is not PDF, JPG, or PNG
- **THEN** the upload is refused, naming the accepted types, and the item's status is unchanged

#### Scenario: An oversized file is rejected
- **GIVEN** an officer uploading a document
- **WHEN** the file exceeds the configured size limit
- **THEN** the upload is refused, stating the limit and the file's actual size, and the item's status is unchanged

#### Scenario: Staff who are not officers cannot upload
- **GIVEN** a non-officer staff-role session
- **WHEN** they call the upload endpoint
- **THEN** the request is refused

#### Scenario: An accepted upload's real bytes are stored
- **GIVEN** an officer uploading a PDF within the size limit
- **WHEN** the upload is accepted
- **THEN** the item's real file bytes are stored and the checklist reports it as downloadable

### Requirement: An officer can verify a received document
An officer SHALL be able to move a Received checklist item to Verified. Verifying an item that is not Received SHALL be refused.

#### Scenario: A Received item can be verified
- **GIVEN** a checklist item in Received status
- **WHEN** an officer verifies it
- **THEN** its status becomes Verified

#### Scenario: A Missing or already-Verified item cannot be verified
- **GIVEN** a checklist item that is Missing or already Verified
- **WHEN** an officer attempts to verify it
- **THEN** the request is refused and the item's status is unchanged

### Requirement: A stored document can be downloaded by an authorized viewer
The system SHALL offer a download of a checklist item's stored file to an authorized viewer: a staff member in the application's own tenant, or the borrower who owns the application. A request for an item with no stored file, or from a viewer who is neither, SHALL be refused.

#### Scenario: An officer downloads an uploaded intake document
- **GIVEN** a checklist item with a stored file, uploaded by an officer
- **WHEN** a staff member in the application's tenant requests it
- **THEN** the real stored bytes are returned

#### Scenario: A borrower downloads their own closing document
- **GIVEN** a closing-document checklist item with a stored file
- **WHEN** the borrower who owns the application requests it
- **THEN** the real stored bytes are returned

#### Scenario: A viewer outside the application's tenant or ownership is refused
- **GIVEN** a checklist item with a stored file
- **WHEN** a staff member from a different tenant, or a borrower who does not own the application, requests it
- **THEN** the request is refused

#### Scenario: An item with no stored file is refused
- **GIVEN** a checklist item with no stored file
- **WHEN** an authorized viewer requests its download
- **THEN** the request is refused

### Requirement: Closing documents are generated as real files when an offer is accepted
When a borrower accepts their offer, the system SHALL generate the disclosure statement, loan agreement, and promissory note as real files, populated from the same disclosure figures already shown on the disclosure-preview screen, never re-derived independently. Each generated closing-document item SHALL be downloadable immediately, reflecting its own real size and type.

#### Scenario: Accepting an offer produces three real closing documents
- **GIVEN** a borrower accepting their own `Offer`-stage application
- **WHEN** acceptance succeeds
- **THEN** the disclosure statement, loan agreement, and promissory note each exist as a real, downloadable file whose figures match the disclosure-preview screen's own figures for that case

### Requirement: Loan operations can see which closing documents are still awaiting a signature
The system SHALL expose a real, tenant-wide view of every Documentation-stage application's closing documents that are still `Sent for signature`, read-accessible to loan operations and compliance. Loan operations SHALL be able to log a follow-up against a specific document still awaiting a signature; the follow-up SHALL be refused for a document that has already been signed, that was never sent for signature, or that does not exist.

#### Scenario: The signing queue lists only documents genuinely awaiting a signature
- **GIVEN** a Documentation-stage application with one closing document `Sent for signature` and another already `Signed`
- **WHEN** the signing queue is read
- **THEN** only the document still `Sent for signature` appears for that application

#### Scenario: Logging a follow-up records a real timestamp
- **GIVEN** a closing document currently `Sent for signature`
- **WHEN** loan operations logs a follow-up against it
- **THEN** the document's last-follow-up time is set to the current time and is visible the next time the signing queue is read

#### Scenario: A follow-up is refused for a document that is not awaiting a signature
- **GIVEN** a closing document that is `Signed`, or a checklist item id that was never sent for signature
- **WHEN** loan operations attempts to log a follow-up against it
- **THEN** the system refuses, leaving the document unchanged
