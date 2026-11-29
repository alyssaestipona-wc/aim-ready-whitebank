# Spec Delta

## MODIFIED Requirements

### Requirement: Real booking queue screen for loan operations
The console SHALL offer a real (non-simulated) booking queue screen, reading from `apps/api`, reachable only by `ops` and `opssup` roles. It SHALL be `ops` and `opssup`'s default landing screen. It SHALL list real `Booking` and `Pending checker` stage applications, let an `ops` user submit a ready application for booking, and let an `opssup` user check a submitted one. It SHALL also offer an exceptions section listing `Booking`-stage applications with a recorded failure (product, amount, tenor, failure reason, idempotency key, attempt count) with a retry action that resubmits using the application's existing idempotency key, and a reconciliation section showing bookings sent, accounts confirmed, open exceptions, and duplicates detected, computed fresh on load.

Before submission, the screen SHALL show the real pre-booking checklist (approvals complete, documents signed, KYC valid within 12 months, disbursement account verified), computed live with no side effects, and SHALL disable submission until every item passes, naming the outstanding item when it does not. The "approvals complete" item SHALL recognize an application as approved whenever it genuinely has an approved grade and terms - whether reached by a straight-through automated approval or by a human officer-recommend/approver-decide review - and SHALL NOT key off the original automated decision pipeline's own outcome field, which is never updated once a human reviews a case.

#### Scenario: Ops submits a booking from the queue screen
- **GIVEN** a signed-in `ops` user viewing a `Booking`-stage application with documents fully signed
- **WHEN** they submit it for booking
- **THEN** the application moves to `Pending checker` and the screen reflects the new stage

#### Scenario: Opssup checks a booking from the queue screen
- **GIVEN** a signed-in `opssup` user viewing a `Pending checker` application submitted by someone else
- **WHEN** they check and approve it
- **THEN** the screen shows the application as `Disbursed`

#### Scenario: A non-ops, non-opssup user does not see the booking queue screen
- **GIVEN** a staff user who is neither `ops` nor `opssup`
- **WHEN** they open the console's navigation
- **THEN** the real booking queue route is not offered, and a direct request for it is refused

#### Scenario: A simulated core-banking failure surfaces the reason on screen
- **GIVEN** an `opssup` user checking a `Pending checker` application while core banking is configured to simulate a failure
- **WHEN** they check it
- **THEN** the screen shows the failure reason and the application reverts to `Booking`

#### Scenario: A failed booking appears in the exceptions section with a retry action
- **GIVEN** an application reverted to `Booking` after a simulated core-banking failure
- **WHEN** an `ops` user views the booking queue screen
- **THEN** the exceptions section shows it with its failure reason, idempotency key, and attempt count, and offers a retry action

#### Scenario: Retrying a failed booking reuses its idempotency key
- **GIVEN** an exception with idempotency key `K`
- **WHEN** an `ops` user retries it from the exceptions section
- **THEN** the resubmission is sent with the same key `K`, not a newly generated one

#### Scenario: Reconciliation section shows real, live-computed counts
- **GIVEN** a staff user viewing the booking queue screen
- **WHEN** the reconciliation section loads
- **THEN** it shows bookings sent, accounts confirmed, open exceptions, and duplicates detected, freshly computed from `apps/api`, not a cached or hardcoded value

#### Scenario: Ops and opssup sign in and land on the real booking queue
- **GIVEN** an `ops` or `opssup` user's valid credentials
- **WHEN** they sign in
- **THEN** they land directly on the real booking queue

#### Scenario: Selecting a Booking-stage row shows its real pre-booking checklist
- **GIVEN** an `ops` user on the booking queue screen with a `Booking`-stage row
- **WHEN** they select that row
- **THEN** the screen shows the real pass/fail state of every pre-booking checklist item for that application

#### Scenario: Submission is disabled until every checklist item passes
- **GIVEN** a selected `Booking`-stage row with at least one failing checklist item
- **WHEN** the `ops` user views the submit action
- **THEN** it is disabled and names the outstanding item

#### Scenario: A human-reviewed approval shows as approvals complete, not a false negative
- **GIVEN** a `Booking`-stage application that was referred by the automated pipeline, then recommended by an officer and approved by an approver (not a straight-through auto-approval)
- **WHEN** the `ops` user views its pre-booking checklist
- **THEN** the "approvals complete" item passes, showing the actually-approved amount and tenor (the officer/approver's figures, not the originally-requested ones, when they differ)
