# Spec Delta

## ADDED Requirements

### Requirement: A borrower can view their own disbursed loan, read live from core
A signed-in borrower SHALL be able to retrieve their own `Disbursed`-stage application's loan account, repayment schedule, and transaction history. Every figure SHALL be read from, or computed on demand by, the core-banking adapter - never cached or re-derived independently.

#### Scenario: Borrower views their disbursed loan
- **GIVEN** a signed-in borrower with their own application in `Disbursed` stage
- **WHEN** they request that application's loan view
- **THEN** the response includes the loan account, its repayment schedule, and its transaction history

#### Scenario: A not-yet-disbursed application is refused
- **GIVEN** a signed-in borrower with their own application not in `Disbursed` stage
- **WHEN** they request that application's loan view
- **THEN** the request is refused

#### Scenario: Another borrower's or tenant's application is refused the same way as a missing one
- **GIVEN** a `Disbursed`-stage application that does not belong to the signed-in borrower, or belongs to a different tenant
- **WHEN** they request that application's loan view
- **THEN** the request is refused the same way a missing application would be
