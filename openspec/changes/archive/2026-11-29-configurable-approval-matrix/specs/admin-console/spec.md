# Spec Delta

## ADDED Requirements

### Requirement: Real decisioning controls include the delegated-authority limit
The tenant administrator SHALL be able to view and change the approver's real delegated-authority amount limit and allowed grades from the existing real Decisioning controls screen, confirm-gated the same way the kill switch and bureau-down flag already are.

#### Scenario: Administrator views the current delegated authority
- **GIVEN** a signed-in tenant administrator on the real Decisioning controls screen
- **WHEN** the screen loads
- **THEN** it shows the current delegated-authority amount limit and allowed grades, read from `apps/api`

#### Scenario: Administrator raises the amount limit
- **GIVEN** the current delegated-authority amount limit
- **WHEN** the administrator confirms a higher limit
- **THEN** the screen reflects the new limit, and it takes effect on the next approval attempt
