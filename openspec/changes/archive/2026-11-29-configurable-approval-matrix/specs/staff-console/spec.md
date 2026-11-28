# Spec Delta

## ADDED Requirements

### Requirement: Real delegated-authority view
The console SHALL offer a real (non-simulated) read-only view of the approver's current delegated-authority limit and allowed grades, reading from `apps/api`, distinct from the existing simulated `/config/matrix` screen (which keeps its own independent, richer multi-level matrix, unaffected by this requirement).

#### Scenario: Permitted staff view the current delegated authority
- **GIVEN** a signed-in approver, credit risk, or compliance staff member
- **WHEN** they open the real delegated-authority view
- **THEN** it shows the real, current amount limit and allowed grades for their tenant

#### Scenario: A non-permitted staff user does not see the real delegated-authority view
- **GIVEN** a staff user whose role is not approver, credit risk, or compliance
- **WHEN** they open the console's navigation
- **THEN** the real delegated-authority view route is not offered, and a direct request for it is refused
