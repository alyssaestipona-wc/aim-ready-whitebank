# Spec Delta

## ADDED Requirements

### Requirement: Real application detail shows bank statement analysis
The real application detail screen SHALL offer an officer an upload action for a bank statement while the application is `Info requested` with "Bank statements, last 3 months" pending, and SHALL show the resulting simulated analysis (verified monthly salary credit, months of coverage, recurring obligations, average daily balance, returned-items count, and a recommended amount) once it has run, visible before the officer recommends a decision.

#### Scenario: Officer uploads a bank statement and sees the analysis
- **GIVEN** an officer viewing a real application in `Info requested` with a bank statement pending
- **WHEN** they upload a valid bank statement file
- **THEN** the analysis renders on the same screen without navigating away

#### Scenario: A non-officer does not see the upload action
- **GIVEN** a staff user who is not an officer, viewing the same application
- **WHEN** the screen renders
- **THEN** no bank-statement upload action is offered
