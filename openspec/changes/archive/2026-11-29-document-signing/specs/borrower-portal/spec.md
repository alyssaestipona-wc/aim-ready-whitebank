# Spec Delta

## ADDED Requirements

### Requirement: Real accept-offer action on the real status screen
The real application-status screen SHALL offer a real accept-offer action for an `Offer`-stage application: an acknowledgement checkbox for the disclosure statement, and an Accept offer button disabled until it is ticked. A successful acceptance SHALL refresh the screen to its new `Documentation` status.

#### Scenario: Borrower accepts a real offer
- **GIVEN** a signed-in borrower with a real application in `Offer` stage
- **WHEN** they acknowledge the disclosure and select Accept offer
- **THEN** the application's status updates to reflect `Documentation`, without a page reload

#### Scenario: Accept offer stays disabled until acknowledged
- **GIVEN** a signed-in borrower with a real application in `Offer` stage
- **WHEN** the disclosure acknowledgement is not ticked
- **THEN** the Accept offer button is disabled

### Requirement: Real document-signing action on the real status screen
The real application-status screen SHALL offer a real document-signing action for a `Documentation`-stage application: a field for the borrower's typed full name and an agreement tick, matching the SIMULATED sign page's own validation messages. A successful signing SHALL refresh the screen to its new `Booking` status.

#### Scenario: Borrower signs their real closing documents
- **GIVEN** a signed-in borrower with a real application in `Documentation` stage
- **WHEN** they type their full name, tick the agreement, and select Sign documents
- **THEN** the application's status updates to reflect `Booking`, without a page reload

#### Scenario: A name mismatch shows the server's refusal
- **GIVEN** a signed-in borrower with a real application in `Documentation` stage
- **WHEN** they type a name that does not match their account and select Sign documents
- **THEN** the server's refusal, naming the account name they must type, is shown inline

## MODIFIED Requirements

### Requirement: Plain-language stage names cover every real stage
Every real `ApplicationStage` value (`Review`, `Info requested`, `Approval`, `Offer`, `Documentation`, `Booking`, `Declined`, `Disbursed`, `Withdrawn`) SHALL have its own plain-language heading and description, never showing the raw stage string to the borrower.

#### Scenario: An Approval-stage application still reads as "in review"
- **GIVEN** a real application in the `Approval` stage
- **WHEN** the status screen renders
- **THEN** the borrower sees a plain-language "in review" style message, never the word "Approval" as an internal stage label

#### Scenario: A Documentation-stage application reads as needing a signature
- **GIVEN** a real application in the `Documentation` stage
- **WHEN** the status screen renders
- **THEN** the borrower sees a plain-language message naming the closing documents to sign, never the word "Documentation" as an internal stage label

#### Scenario: A Booking-stage application reads as in progress
- **GIVEN** a real application in the `Booking` stage
- **WHEN** the status screen renders
- **THEN** the borrower sees a plain-language "setting up your loan" style message, never the word "Booking" as an internal stage label
