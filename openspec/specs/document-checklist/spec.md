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
An officer SHALL be able to upload a document for one of the application's own checklist items while the application is in an open stage. The upload SHALL be rejected, naming the accepted types, if the file type is not PDF, JPG, or PNG. The upload SHALL be rejected, stating the size limit and the file's actual size, if it exceeds the configured limit. An accepted upload SHALL be scanned before being marked Received.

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
