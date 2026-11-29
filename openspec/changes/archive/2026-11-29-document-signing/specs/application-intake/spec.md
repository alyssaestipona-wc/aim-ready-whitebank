# Spec Delta

## ADDED Requirements

### Requirement: A borrower can accept their own Offer-stage application
A signed-in borrower SHALL be able to accept their own `Offer`-stage application, acknowledging the disclosure statement. Acceptance SHALL be refused unless the disclosure is acknowledged. A successful acceptance SHALL generate the application's closing-document checklist (the disclosure statement immediately Acknowledged, the loan agreement and promissory note Sent for signature) and advance the application's stage to `Documentation`, in a single atomic write.

#### Scenario: Borrower accepts their offer
- **GIVEN** a signed-in borrower with their own application in `Offer` stage
- **WHEN** they accept it with the disclosure acknowledged
- **THEN** the closing-document checklist is created and the application moves to `Documentation`

#### Scenario: Acceptance without acknowledging the disclosure is refused
- **GIVEN** a signed-in borrower with their own application in `Offer` stage
- **WHEN** they attempt to accept it without acknowledging the disclosure
- **THEN** the request is refused and the application stays in `Offer`

#### Scenario: Acceptance of an application not in Offer is refused
- **GIVEN** a signed-in borrower with their own application not in `Offer` stage
- **WHEN** they attempt to accept it
- **THEN** the request is refused

#### Scenario: Another borrower's or tenant's application is refused the same way as a missing one
- **GIVEN** an `Offer`-stage application that does not belong to the signed-in borrower, or belongs to a different tenant
- **WHEN** they attempt to accept it
- **THEN** the request is refused the same way as a request for a non-existent application

### Requirement: A borrower can e-sign their closing documents
A signed-in borrower with their own `Documentation`-stage application SHALL be able to sign every currently pending closing document at once, given their full account name (matched case-insensitively, trimmed) and an agreement tick. This is a SIMULATED e-signature with no real signature image or cryptography.

#### Scenario: Signing advances the stage once everything is signed
- **GIVEN** a signed-in borrower with their own `Documentation`-stage application, every closing document pending signature
- **WHEN** they sign successfully
- **THEN** every closing-document item becomes Signed or Acknowledged and the same write advances the application to `Booking`

#### Scenario: Borrower signs their closing documents
- **GIVEN** a signed-in borrower with their own application in `Documentation` stage, with closing documents pending signature
- **WHEN** they sign with their correct name and the agreement ticked
- **THEN** every pending closing document becomes Signed and the application moves to `Booking`

#### Scenario: A name that does not match the account is refused
- **GIVEN** a signed-in borrower with their own application in `Documentation` stage
- **WHEN** they attempt to sign with a name that does not match their account name
- **THEN** the request is refused, naming the account name they must type

#### Scenario: Signing without the agreement tick is refused
- **GIVEN** a signed-in borrower with their own application in `Documentation` stage
- **WHEN** they attempt to sign without ticking the agreement
- **THEN** the request is refused

#### Scenario: Signing is refused when there is nothing pending
- **GIVEN** a signed-in borrower with their own application not in `Documentation` stage, or with no closing document pending signature
- **WHEN** they attempt to sign
- **THEN** the request is refused

#### Scenario: Another borrower's or tenant's application is refused the same way as a missing one
- **GIVEN** a `Documentation`-stage application that does not belong to the signed-in borrower, or belongs to a different tenant
- **WHEN** they attempt to sign it
- **THEN** the request is refused the same way as a request for a non-existent application
