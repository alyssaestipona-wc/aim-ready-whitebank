# Spec Delta

## ADDED Requirements

### Requirement: Real decisioning controls include the core-banking simulated-failure toggle
The tenant administrator SHALL be able to view and change the core-banking simulated-failure flag from the existing real Decisioning controls screen, confirm-gated the same way the kill switch and bureau-down flag already are.

#### Scenario: Administrator views the current core-banking failure state
- **GIVEN** a signed-in tenant administrator on the real Decisioning controls screen
- **WHEN** the screen loads
- **THEN** it shows the current core-banking simulated-failure state, read from `apps/api`

#### Scenario: Administrator turns the core-banking failure simulation on
- **GIVEN** the core-banking simulated-failure flag is off
- **WHEN** the administrator turns it on
- **THEN** the screen reflects the on state, and every booking check attempted afterward fails with a recorded reason until it is turned off
