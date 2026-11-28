# Spec Delta

## MODIFIED Requirements

### Requirement: Staff can view a single application's full decision record
A staff user SHALL be able to retrieve one application belonging to their own tenant, including its full decision record (score, grade, probability of default, rule-by-rule results, reasons, outcome, trigger, rule-set version, model version), its consent records, and a synthesized, newest-first activity history of the actions currently reflected on the application's own stored fields (submission, each consent capture, pick, recommendation, decision). The history reflects only data currently retained on the application's own row; an action whose fields were since overwritten or cleared by a later action (for example, a pick once the case has been recommended, an information request that has since been resolved, or a recommendation superseded by a return-and-re-recommend cycle) SHALL NOT appear once that data is gone.

#### Scenario: Staff views an application's decision summary
- **GIVEN** a staff user and an application in their own tenant with a persisted decision record
- **WHEN** they request that application's detail
- **THEN** the response includes the decision's score, grade, every rule result, every reason, and the rule-set and model versions exactly as persisted

#### Scenario: Staff cannot view another tenant's application
- **GIVEN** a staff user in tenant "kalinaw" and an application belonging to a different tenant
- **WHEN** they request that application's detail
- **THEN** the request is refused the same way a missing application would be, revealing nothing about its existence

#### Scenario: Staff sees the activity history newest-first
- **GIVEN** an application that has been submitted, recommended and decided
- **WHEN** a staff user requests its detail
- **THEN** the response includes a history listing submission, recommendation and decision events, each with who did it and when, ordered newest first

#### Scenario: A pick is visible only before the case is recommended
- **GIVEN** an application that has been picked by an officer but not yet recommended
- **WHEN** a staff user requests its detail
- **THEN** the history includes the pick event, naming the officer and when it happened

#### Scenario: A currently-active information request appears in the history
- **GIVEN** an application presently in the `Info requested` stage
- **WHEN** a staff user requests its detail
- **THEN** the history includes an entry for the information request, timed to when the application entered that stage
