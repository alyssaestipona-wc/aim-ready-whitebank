# Spec Delta

## MODIFIED Requirements

### Requirement: An approver can decide a referred application
An approver SHALL be able to approve or decline an `Approval`-stage, recommended application, moving it to `Offer` or `Declined`. Approving uses the recommendation's amount and tenor. The approver SHALL never be the officer who made the recommendation. Deciding an application with no recommendation, or not in `Approval`, SHALL be refused. A refused self-approval attempt SHALL be recorded in the audit log.

#### Scenario: Approving a referred application within authority
- **GIVEN** an `Approval`-stage application recommended by a different user, with amount and grade within the approver's authority
- **WHEN** the approver approves it
- **THEN** the application moves to `Offer`, records who decided it, and the response includes the monthly repayment computed from the recommendation's amount and tenor

#### Scenario: Declining a referred application with a reason code
- **GIVEN** an `Approval`-stage application recommended by a different user
- **WHEN** the approver declines it with a valid reason code
- **THEN** the application moves to `Declined` and records who decided it and the reason code

#### Scenario: Deciding an application not in Review
- **GIVEN** an application in `Review`, `Offer`, `Declined`, `Disbursed`, or `Withdrawn`
- **WHEN** an approver attempts to decide it
- **THEN** the request is refused

#### Scenario: Approving own recommendation is refused
- **GIVEN** an `Approval`-stage application recommended by the current approver
- **WHEN** that same user attempts to decide it
- **THEN** the request is refused, naming the segregation-of-duties rule, and the application stays in `Approval`

#### Scenario: A blocked self-approval attempt is audit-logged
- **GIVEN** an approver attempts to decide an application they themselves recommended
- **WHEN** the attempt is refused
- **THEN** an audit-log entry records the attempt, the application, and the actor

## ADDED Requirements

### Requirement: A compliance user can see segregation-of-duties data
A compliance user SHALL be able to retrieve every blocked self-approval attempt and every clean maker-checker pair (a decided application recommended and decided by different users) for their tenant. Staff who are not compliance SHALL be refused.

#### Scenario: Compliance retrieves segregation-of-duties data
- **GIVEN** a tenant with both a blocked self-approval attempt and a normally-decided application
- **WHEN** a compliance user requests segregation-of-duties data
- **THEN** the response includes both, scoped to their own tenant

#### Scenario: Staff who are not compliance cannot use the endpoint
- **GIVEN** a non-compliance staff-role session
- **WHEN** they call the segregation-of-duties endpoint
- **THEN** the request is refused
