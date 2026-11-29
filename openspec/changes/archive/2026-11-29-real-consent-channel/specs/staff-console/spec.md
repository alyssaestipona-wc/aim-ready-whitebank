# Spec Delta

## MODIFIED Requirements

### Requirement: Real consent records screen for compliance
The console SHALL offer a real (non-simulated) consent records screen, reading from `apps/api`, reachable only by the compliance role, replacing the existing simulated Consent records screen's data source. It SHALL list every real consent record for the tenant, filterable by kind and channel, and searchable by borrower email or application id.

#### Scenario: Compliance opens the real consent records screen
- **GIVEN** a signed-in compliance user
- **WHEN** they open the real consent records screen
- **THEN** the screen shows real consent records read from `apps/api`

#### Scenario: A non-compliance user does not see the real consent records screen
- **GIVEN** a staff user who is not compliance
- **WHEN** they open the console's navigation
- **THEN** the real consent records route is not offered, and a direct request for it is refused

#### Scenario: Filtering and searching on the screen
- **GIVEN** the real consent records screen showing records of more than one kind and borrower
- **WHEN** compliance filters by kind or searches by borrower email
- **THEN** the screen shows only the matching records

#### Scenario: Filtering by channel on the screen
- **GIVEN** the real consent records screen showing records captured on more than one channel
- **WHEN** compliance filters by channel
- **THEN** the screen shows only records captured on that channel
