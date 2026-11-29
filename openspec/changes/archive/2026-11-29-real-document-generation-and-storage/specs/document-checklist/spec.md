# Spec Delta

## MODIFIED Requirements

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

## ADDED Requirements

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
