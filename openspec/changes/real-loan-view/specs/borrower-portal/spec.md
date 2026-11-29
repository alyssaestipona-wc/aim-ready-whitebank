# Spec Delta

## ADDED Requirements

### Requirement: Real loan view on the real application-status screen
The real application-status screen SHALL offer a real loan view for a `Disbursed`-stage application: the loan number and outstanding balance, release details and effective rate, and the full repayment schedule paginated 12 per page - reading from `apps/api`, distinct from the existing simulated Loan page, which continues to show simulated data unaffected by this requirement. The screen SHALL label the loan number, balance, and repayment schedule as read from core banking.

#### Scenario: Borrower views their real loan
- **GIVEN** a signed-in borrower with their own application in `Disbursed` stage
- **WHEN** they open the real application-status screen
- **THEN** it shows the loan number, outstanding balance, release details, effective rate, and paginated repayment schedule, read from `apps/api`

#### Scenario: A non-disbursed application shows no loan view
- **GIVEN** a signed-in borrower with their own application not in `Disbursed` stage
- **WHEN** they open the real application-status screen
- **THEN** no loan view is shown for that application

### Requirement: Release details on the real loan view are not labeled as core-banking data
Release details and effective rate, shown alongside the real loan view, are computed by the same shared disclosure calculation used elsewhere in this system, not core-banking data, and SHALL NOT be labeled as read from core banking.

#### Scenario: Release details are shown without a core-banking label
- **GIVEN** a signed-in borrower viewing their real loan view
- **WHEN** release details and effective rate are shown
- **THEN** they are not labeled as read from core banking
