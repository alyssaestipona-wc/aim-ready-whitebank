# Spec Delta

## MODIFIED Requirements

### Requirement: Real document-signing action on the real status screen
The real application-status screen SHALL offer a real document-signing action for a `Documentation`-stage application: a field for the borrower's typed full name and an agreement tick, matching the SIMULATED sign page's own validation messages. A successful signing SHALL apply a real cryptographic digital signature to the loan agreement and promissory note, using a self-signed, demo-grade certificate explicitly disclosed as such, and SHALL refresh the screen to its new `Booking` status with the signed documents downloadable.

#### Scenario: Borrower signs their real closing documents
- **GIVEN** a signed-in borrower with a real application in `Documentation` stage
- **WHEN** they type their full name, tick the agreement, and select Sign documents
- **THEN** the application's status updates to reflect `Booking`, without a page reload, and the loan agreement and promissory note are real, digitally signed, downloadable files

#### Scenario: A name mismatch shows the server's refusal
- **GIVEN** a signed-in borrower with a real application in `Documentation` stage
- **WHEN** they type a name that does not match their account and select Sign documents
- **THEN** the server's refusal, naming the account name they must type, is shown inline
