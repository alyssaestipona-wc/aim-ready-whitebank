# Spec Delta

## MODIFIED Requirements

### Requirement: Staff can list applications for their tenant
A staff user (branch, officer, approver, ops, opssup, risk, or compliance role) SHALL be able to retrieve a list of applications belonging to their own tenant, optionally filtered by stage and by product, with each row carrying its decision outcome and grade. For every role except `branch`, this is every application in their own tenant, none from any other tenant. For the `branch` role specifically, it is further scoped to applications captured at their own branch only (see `staff-console`'s queue-tabs requirement) - a `branch`-role account with no branch of its own recorded receives no applications, not every application in the tenant.

#### Scenario: Staff lists their tenant's applications
- **GIVEN** a staff user, other than the `branch` role, signed in to tenant "kalinaw"
- **WHEN** they request the applications list
- **THEN** they receive every application whose tenant identifier is "kalinaw", and none from any other tenant

#### Scenario: Filtering by stage
- **GIVEN** a staff user requesting the applications list with a stage filter of "Review"
- **WHEN** the list is returned
- **THEN** only applications currently in the "Review" stage are included

#### Scenario: A borrower cannot list applications
- **GIVEN** a signed-in borrower
- **WHEN** they call the applications list endpoint
- **THEN** the request is refused

#### Scenario: A branch officer's list is scoped to their own branch, not the whole tenant
- **GIVEN** a `branch`-role staff user whose own account has a branch recorded, and applications captured at both their own branch and at least one other branch in the same tenant
- **WHEN** they request the applications list
- **THEN** only applications captured at their own branch are included

#### Scenario: A branch officer with no branch recorded receives no applications
- **GIVEN** a `branch`-role staff user whose own account has no branch recorded
- **WHEN** they request the applications list
- **THEN** no applications are returned, even though applications exist in their tenant
