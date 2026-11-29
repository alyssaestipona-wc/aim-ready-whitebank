# Spec Delta

## ADDED Requirements

### Requirement: Loan operations can see which closing documents are still awaiting a signature
The system SHALL expose a real, tenant-wide view of every Documentation-stage
application's closing documents that are still `Sent for signature`,
read-accessible to loan operations and compliance. Loan operations SHALL be
able to log a follow-up against a specific document still awaiting a
signature; the follow-up SHALL be refused for a document that has already
been signed, that was never sent for signature, or that does not exist.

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
