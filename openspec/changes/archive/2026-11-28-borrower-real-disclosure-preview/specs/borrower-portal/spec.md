# Spec Delta

## ADDED Requirements

### Requirement: Real disclosure preview on the real status screen
The real application status screen SHALL offer a real disclosure preview for an `Offer`-stage application, showing amount financed, fee, net proceeds, monthly payment, total of payments, finance charge and effective rate, reading from `apps/api` - distinct from the existing simulated Offer screen, which continues to show simulated terms unaffected by this requirement.

#### Scenario: Borrower views the real loan terms for an approved application
- **GIVEN** a signed-in borrower with a real application in `Offer` stage
- **WHEN** they open its loan terms on the real status screen
- **THEN** they see the real disclosure figures for that application

#### Scenario: The action is not offered for an application that isn't yet approved
- **GIVEN** a real application not in `Offer` stage
- **WHEN** the status screen renders that application
- **THEN** no loan-terms action is shown for it
