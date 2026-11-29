# Spec Delta

## MODIFIED Requirements

### Requirement: Real applications screen offers queue tabs and a Pick action
The real applications list screen SHALL offer My queue, Team queue, and Unassigned tabs. The Team queue tab SHALL be scoped to the shared `Review`/`Info requested` referral pool, not every application regardless of stage. The Unassigned tab SHALL offer a Pick action on each row, available only to the officer role. Each row SHALL show the applicant's name and the decision pipeline's top referral reason (empty for a straight-through auto-approve), alongside product, amount, tenor, stage, decision outcome, and grade. This screen SHALL be the landing screen for the `branch` and `officer` roles, replacing the retired simulated `/queues` screen. For the `branch` role, every tab (My queue, Team queue, Unassigned) and the queue KPI counts SHALL be additionally scoped to applications captured at the caller's own branch; the bank-wide open-case count SHALL remain tenant-wide, not branch-scoped.

#### Scenario: Officer switches between queue tabs
- **GIVEN** a signed-in officer on the real applications screen
- **WHEN** they select the My queue, Team queue, or Unassigned tab
- **THEN** the list shows only the applications that tab's filter matches

#### Scenario: Team queue is scoped to the shared referral pool
- **GIVEN** applications in Review, Info requested, Approval, and Disbursed stages in the tenant
- **WHEN** a staff user opens the Team queue tab
- **THEN** only the Review and Info-requested applications appear, regardless of who they are assigned to

#### Scenario: Officer picks an unassigned application
- **GIVEN** an officer on the Unassigned tab
- **WHEN** they pick a row
- **THEN** the application moves out of the Unassigned tab and into their My queue tab

#### Scenario: A non-officer does not see the Pick action
- **GIVEN** a staff user who is not an officer, on the Unassigned tab
- **WHEN** the tab renders
- **THEN** no Pick action is shown

#### Scenario: A branch officer or loan officer lands on the real work-queues screen after sign-in
- **GIVEN** a branch officer or loan officer signing in
- **WHEN** sign-in succeeds
- **THEN** they land on the real work-queues screen (`/live-applications`), not the retired simulated `/queues` screen

#### Scenario: A branch officer only sees their own branch's applications
- **GIVEN** two branch-assisted applications captured at different branches, and a branch officer belonging to one of them
- **WHEN** that officer opens any queue tab, or views the queue KPI counts
- **THEN** only applications captured at their own branch are included, and the bank-wide open-case count still reflects the whole tenant
