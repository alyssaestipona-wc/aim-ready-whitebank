# Spec Delta

## ADDED Requirements

### Requirement: Real segregation of duties screen
The console SHALL offer a real (non-simulated) segregation-of-duties screen, reading from `apps/api`, distinct from the existing simulated `/compliance/audit` screen. It SHALL be reachable only by the compliance role and SHALL list every real blocked self-approval attempt and every real clean maker-checker pair.

#### Scenario: Compliance opens the real segregation-of-duties screen
- **GIVEN** a signed-in compliance user
- **WHEN** they open the real segregation-of-duties screen
- **THEN** the screen shows real blocked attempts and real clean maker-checker pairs

#### Scenario: A non-compliance user does not see the real segregation-of-duties screen
- **GIVEN** a staff user who is not compliance
- **WHEN** they open the console's navigation
- **THEN** the real segregation-of-duties route is not offered, and a direct request for it is refused
