# Spec Delta

## MODIFIED Requirements

### Requirement: Compliance views
Compliance SHALL see the audit log, consent records, AML escalations, related-party lending and model governance findings. Credit risk SHALL also see model governance. Each SHALL be filterable and paginated. Marking an AML escalation reviewed and exported SHALL be recorded in the audit log.

#### Scenario: AML escalation exported
- **GIVEN** compliance on AML escalations with an open escalation
- **WHEN** "Mark reviewed and export" is selected
- **THEN** its status becomes "Exported to AML system" and the audit log records it

#### Scenario: Audit log filter
- **GIVEN** compliance on the audit log
- **WHEN** the audit log is filtered by role, or searched for a person's email
- **THEN** only matching entries are shown, paginated

## ADDED Requirements

### Requirement: Real audit log screen for compliance
The console SHALL offer a real (non-simulated) audit log screen, reading from `apps/api`'s `GET /audit-log`, reachable only by the compliance role, replacing the existing simulated Audit log screen's data source. It SHALL list every real audit-log entry for the tenant, newest first, filterable by actor role and by action, and searchable by actor email, action or case id.

#### Scenario: Compliance opens the real audit log screen
- **GIVEN** a signed-in compliance user
- **WHEN** they open the audit log screen
- **THEN** the screen shows real audit-log entries read from `apps/api`

#### Scenario: A non-compliance user does not see the real audit log screen
- **GIVEN** a staff user who is not compliance
- **WHEN** they open the console's navigation
- **THEN** the audit log route is not offered, and a direct request for it is refused

#### Scenario: Filtering by role and action on the screen
- **GIVEN** the real audit log screen showing entries from more than one actor role and action
- **WHEN** compliance filters by role or by action
- **THEN** the screen shows only the matching entries

#### Scenario: An entry tied to a case links to the real case
- **GIVEN** an audit-log entry whose detail carries an application id
- **WHEN** compliance activates that row
- **THEN** the screen navigates to that application's real case detail screen
