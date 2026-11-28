# Spec Delta

## ADDED Requirements

### Requirement: A borrower can preview the real disclosure for an approved application
A signed-in borrower SHALL be able to retrieve the Truth-in-Lending disclosure (amount financed, fee, net proceeds, monthly payment, total of payments, finance charge, effective rate) for their own application once it is in `Offer` stage, computed from the application's own approved amount, tenor and grade - never re-derived independently of the shared calculation used elsewhere in the system.

#### Scenario: Borrower previews the disclosure for an approved application
- **GIVEN** a signed-in borrower with their own application in `Offer` stage
- **WHEN** they request its disclosure
- **THEN** the response shows the disclosure figures computed from that application's own approved amount, tenor and grade

#### Scenario: Disclosure is refused for an application not yet approved
- **GIVEN** an application not in `Offer` stage
- **WHEN** its borrower requests the disclosure
- **THEN** the request is refused

#### Scenario: A borrower cannot retrieve another borrower's disclosure
- **GIVEN** two borrowers in the same tenant, one with an `Offer`-stage application
- **WHEN** the other borrower requests that application's disclosure
- **THEN** the request is refused
