# Spec Delta

## ADDED Requirements

### Requirement: An officer can analyze an uploaded bank statement
When an `Info requested` application has "Bank statements, last 3 months" (`ri1`) as a pending requested item, an officer SHALL be able to upload a bank statement against that item and receive a simulated income/obligation analysis and a recommended amount. The analysis SHALL be stored separately from the application's decision record and SHALL NOT alter that record.

#### Scenario: Officer uploads a bank statement and receives the analysis
- **GIVEN** an application in `Info requested` with `ri1` among its requested items
- **WHEN** an officer uploads a valid bank statement file against that item
- **THEN** the response includes the simulated analysis, and the application's own decision record is unchanged

#### Scenario: Upload is refused when no bank statement was requested
- **GIVEN** an application in `Info requested` without `ri1` among its requested items, or an application not in `Info requested` at all
- **WHEN** an officer attempts to upload a bank statement
- **THEN** the request is refused

#### Scenario: Upload is refused for the wrong file type or an oversized file
- **GIVEN** an application awaiting a bank statement
- **WHEN** an officer uploads a file of an unsupported type, or one larger than the configured size limit
- **THEN** the request is refused with a message naming the specific problem

#### Scenario: Staff who are not officers cannot use the endpoint
- **GIVEN** a non-officer staff-role session
- **WHEN** they call the bank-statement-analysis endpoint
- **THEN** the request is refused
