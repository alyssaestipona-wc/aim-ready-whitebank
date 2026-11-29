# staff-console Specification

## Purpose

The staff console is the web app bank staff use to work loan applications from
intake to booking, review reports and compliance records, and maintain tenant
configuration. In this phase every screen runs on simulated data.

## Requirements

### Requirement: Staff sign-in is two-step
The console SHALL ask for email and password first, checked against the real identity service (`api-auth`) rather than an in-memory mock array. It SHALL show the authentication-code field only after a known staff email and correct password, and sign the user in after the identity service verifies a six-digit code. The page SHALL NOT list demo accounts. The seeded tenant-administrator email SHALL be refused here with a console-specific message instead of the generic incorrect-credentials error, since the administrator signs in at the separate admin console.

#### Scenario: Wrong password
- **GIVEN** the sign-in page
- **WHEN** `approver@kalinawbank.ph` is entered with a wrong password and the user selects Continue
- **THEN** a red inline error "Email or password is incorrect." is shown and no code field appears

#### Scenario: Correct credentials reveal the code step
- **GIVEN** the sign-in page at the email and password step
- **WHEN** `approver@kalinawbank.ph` and the demo password are submitted
- **THEN** the email is shown with a Change link, an "Authentication code" field appears, and the button reads "Verify and sign in"

#### Scenario: Invalid code
- **GIVEN** the code step after valid credentials for `approver@kalinawbank.ph`
- **WHEN** a code that is not six digits, or one the identity service does not recognize, is submitted
- **THEN** a red inline error "That code is incorrect. Try again." is shown

#### Scenario: Successful sign-in lands on the role's home screen
- **GIVEN** the code step for `approver@kalinawbank.ph`
- **WHEN** the approver completes the code step
- **THEN** the identity service issues a session, the console stores it in `wbl_staff_session`, and the approver lands on Approvals, and each other role lands on its own home screen (branch and loan officer: Work queues; loan operations and supervisor: Booking; credit risk: Decisioning dashboard; compliance: Audit log)

#### Scenario: Administrator email is refused here
- **GIVEN** the sign-in page at the email and password step
- **WHEN** the seeded tenant-administrator email is submitted with its correct password
- **THEN** a red inline error "Tenant administrators sign in at the separate admin console." is shown and no code field appears

#### Scenario: Identity service unavailable
- **GIVEN** the sign-in page at either step
- **WHEN** credentials or a code are submitted while the identity service is unreachable
- **THEN** a distinct "We can't sign you in right now. Try again shortly." error is shown, not the generic incorrect-credentials or invalid-code message

### Requirement: Staff routes are role-scoped and checked on the server
Each staff route SHALL be reachable only by the roles the prototype's navigation grants. The sidebar SHALL list only permitted routes. A request for a forbidden route SHALL be refused before the page renders, by a server-side session check, and SHALL show the "You don’t have access to this" screen.

#### Scenario: Forbidden route by URL
- **GIVEN** a branch officer is signed in
- **WHEN** the browser requests the Audit log route directly
- **THEN** the access-denied screen is shown with a "Go to my work" button, and the Audit log content is not rendered

#### Scenario: Signed-out request
- **GIVEN** no staff session
- **WHEN** any console route other than sign-in is requested
- **THEN** the user is redirected to sign-in

#### Scenario: Compliance is read-only
- **GIVEN** the compliance role
- **WHEN** a case, the booking queue or a configuration screen is opened
- **THEN** the content is visible but every state-changing action is disabled or absent, except revealing a government ID, which is audit-logged as in the prototype

#### Scenario: Compliance exports its own AML escalations
- **GIVEN** the compliance role on AML escalations, a screen only compliance can open
- **WHEN** "Mark reviewed and export" is selected
- **THEN** the export is allowed, as the prototype does, and audit-logged

### Requirement: Console shell
Every signed-in console page SHALL show:
- a slim top strip with the app name, a link to the borrower web app, and a link to the admin console;
- a header with breadcrumbs, a notifications bell and an account menu;
- a grouped sidebar with the user's name, role and a sign-out button beside them.

The header SHALL NOT have a search bar. The Guided demo control SHALL NOT appear.

#### Scenario: Sign out from sidebar
- **GIVEN** any signed-in staff user
- **WHEN** the user selects the sign-out button beside their details at the bottom of the sidebar
- **THEN** the session ends and the sign-in page is shown

#### Scenario: Unknown route
- **GIVEN** a signed-in staff user
- **WHEN** a route that does not exist is requested
- **THEN** a "Not found" page with a "Go to my work" button is shown

#### Scenario: Top strip links to the admin console
- **GIVEN** any signed-in staff user
- **WHEN** the top strip's admin console link is selected
- **THEN** the admin console's sign-in page opens in place of the staff console, with no staff session carried over

### Requirement: Notifications
The bell SHALL open a dropdown with role-specific notifications, newest first, with an unread count. It SHALL load 10 more as the list is scrolled, and offer "Mark all as read" and "View all notifications". The notifications page SHALL show an unread count and a paginated, filterable list (10 per page). It SHALL NOT show summary cards.

#### Scenario: Dropdown loads on scroll
- **GIVEN** more than 10 notifications
- **WHEN** the dropdown list is scrolled to its end
- **THEN** 10 more items are appended, with no page buttons, until "You’ve reached the end" shows

#### Scenario: Notifications page
- **GIVEN** the bell dropdown is open
- **WHEN** "View all notifications" is selected
- **THEN** the notifications page shows "N unread", Status and Type filters, search, and the first 10 items with numbered pagination

#### Scenario: Opening a notification
- **GIVEN** an unread notification about a case
- **WHEN** a notification is selected
- **THEN** it is marked read and the user is taken to the case or screen it refers to

### Requirement: Lists are searchable, filterable and paginated
Every table, log and growing list SHALL offer search, the filters the prototype defines for it, and pagination (10 rows per page unless the prototype sets another size). It SHALL show an empty state when nothing matches.

Pagination covers queues, applications, audit, reports tables, configuration lists and case activity history (8 per page).

The simulated data SHALL hold more than one page for each list.

#### Scenario: Paging a list
- **GIVEN** All applications with more than 10 rows
- **WHEN** page 2 is selected
- **THEN** rows 11–20 are shown and the footer reads "Showing 11–20 of N"

#### Scenario: No matches
- **GIVEN** All applications
- **WHEN** a search matches nothing
- **THEN** a "No matches" empty state with a hint to clear the filters is shown, and a Clear control resets search and filters

### Requirement: Work queues and SLA watch
Branch officers, loan officers, approvers, loan operations and compliance SHALL see their own queue, with tabs that include an unassigned queue. An SLA watch list SHALL show cases by hours left, with breached and at-risk cases flagged. A loan officer SHALL be able to pick an unassigned case.

#### Scenario: Pick an unassigned case
- **GIVEN** a loan officer viewing an unassigned case in Review
- **WHEN** "Pick this case" is selected
- **THEN** the officer becomes the owner, a toast confirms it, and the pick is recorded in the case history

### Requirement: Case detail
A case page SHALL show:
- the applicant summary, with the government ID masked and a Reveal action that is audit-logged;
- the decision summary, with score, grade, rules fired and reason codes;
- the documents, each opening in a document viewer;
- the paginated activity history, filterable by actor;
- an actions card whose actions depend on the case stage and the user's role.

#### Scenario: Reveal government ID
- **GIVEN** a loan officer on a case page with the ID masked
- **WHEN** Reveal is selected and confirmed in the dialog
- **THEN** the full ID is shown and a history entry records the reveal

#### Scenario: View a document
- **GIVEN** a case page with a verified government ID document
- **WHEN** a document that is not missing is selected
- **THEN** a dialog shows a rendered preview with file name, version and who added it; missing documents are not clickable

### Requirement: Real applications list and detail
The console SHALL offer an Applications screen reading real application data from `apps/api` (not the simulated store): a list (id, product, amount, tenor, stage, decision outcome and grade) and a detail view (full decision summary, the three consent records, and a newest-first activity history). This screen is distinct from the console's existing simulated work queues and case-detail screen, which continue to show simulated cases unaffected by this requirement.

#### Scenario: Staff opens the real applications list
- **GIVEN** a signed-in staff user with permission to view applications
- **WHEN** they open the Applications screen
- **THEN** they see every real application for their tenant, each row showing product, amount, tenor, stage and decision outcome

#### Scenario: Staff opens a real application's detail
- **GIVEN** a real application in the staff user's tenant
- **WHEN** they open its detail view
- **THEN** they see its decision summary (score, grade, rule results, reasons, rule-set and model versions) and its three consent records

#### Scenario: Staff sees the activity history on the detail screen
- **GIVEN** a real application with a submission, a recommendation and a decision
- **WHEN** a staff user opens its detail view
- **THEN** an activity-history section lists those events newest first, each with who did it and when

### Requirement: Real application detail offers approve/decline to the approver
The real application detail screen SHALL offer Approve, Decline, and Return to officer actions to a signed-in approver, visible only while the application is in the `Approval` stage and shows its officer's recommendation. Declining SHALL require choosing a reason code from the fixed seeded list before it can be sent. Approving SHALL be refused, with an inline message, when the signed-in approver made the recommendation. Approving SHALL show the real monthly repayment and require explicit confirmation before the decision is sent.

#### Scenario: Approver sees the actions on a referred application
- **GIVEN** an approver viewing a real application in the `Approval` stage
- **WHEN** the detail screen renders
- **THEN** Approve, Decline, and Return to officer actions are shown, alongside the officer's recommendation (decision, amount, tenor, override flag, reason)

#### Scenario: Actions are hidden once decided
- **GIVEN** a real application already in `Offer` or `Declined`
- **WHEN** an approver views its detail
- **THEN** none of the three actions are shown

#### Scenario: A non-approver does not see the actions
- **GIVEN** a staff user who is not an approver, viewing a real application in `Approval`
- **WHEN** the detail screen renders
- **THEN** none of the three actions are shown

#### Scenario: Approving own recommendation is blocked in the UI
- **GIVEN** an approver who made the recommendation on the application they are viewing
- **WHEN** they attempt to approve it
- **THEN** an inline error names the segregation-of-duties rule and the case is unchanged

#### Scenario: Approving shows the repayment and requires confirmation before sending
- **GIVEN** an approver about to approve a recommended application
- **WHEN** they select Approve
- **THEN** a confirmation step shows the real monthly repayment and the decision is sent only after they explicitly confirm

#### Scenario: Cancelling the confirmation sends nothing
- **GIVEN** the approve confirmation step is showing the real monthly repayment
- **WHEN** the approver cancels instead of confirming
- **THEN** no decision is sent and the application is unchanged

### Requirement: Real approvals queue for the approver role
The console SHALL offer a real (non-simulated) approvals queue screen, reading from `apps/api`. It SHALL list real `Approval`-stage applications. It SHALL be the approver role's default landing screen.

#### Scenario: Approver opens the real approvals queue
- **GIVEN** a signed-in approver with real `Approval`-stage applications in their tenant
- **WHEN** they open the real approvals queue
- **THEN** the list shows those applications

#### Scenario: A non-approver does not see the real approvals queue
- **GIVEN** a staff user who is not an approver
- **WHEN** they open the console's navigation
- **THEN** the real approvals queue route is not offered, and a direct request for it is refused

#### Scenario: Approver signs in and lands on the real approvals queue
- **GIVEN** an approver's valid credentials
- **WHEN** they sign in
- **THEN** they land directly on the real approvals queue

### Requirement: The real approvals queue shows real KPI tiles
The real approvals queue SHALL show KPI tiles (waiting on the approver, decided today, overrides this week, median time to decide), computed from real data, never hardcoded.

#### Scenario: KPI tiles reflect real data
- **GIVEN** a signed-in approver viewing the real approvals queue
- **WHEN** the screen renders
- **THEN** each KPI tile shows the real, current count or median for their tenant

### Requirement: Real SLA-watch screen lists every open case soonest-due first
The console SHALL offer a real (non-simulated) SLA-watch screen, reading from `apps/api`, distinct from the existing simulated `/sla` screen. It SHALL list every open real application (not `Declined`, `Disbursed`, or `Withdrawn`), ordered soonest-due first.

#### Scenario: Staff user opens the real SLA-watch screen
- **GIVEN** a signed-in staff user with real open applications across several stages in their tenant
- **WHEN** they open the real SLA-watch screen
- **THEN** the list shows those applications ordered by least time remaining first, and never includes a `Declined`, `Disbursed`, or `Withdrawn` application

### Requirement: Real SLA-watch screen shows breach and at-risk KPI tiles
The real SLA-watch screen SHALL show KPI tiles for the count of breached cases, the count due within 2 hours, and the count on track, computed from real data, never hardcoded.

#### Scenario: KPI tiles reflect real data
- **GIVEN** a mix of breached, at-risk, and on-track real open applications
- **WHEN** the screen renders
- **THEN** each KPI tile shows the real, current count for their tenant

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

### Requirement: Officer review actions
In Review, the owning loan officer SHALL be able to:
- request information from the borrower, choosing at least one item, which moves the case to Info requested;
- recommend approve, counter-offer or decline, which moves the case to Approval.

A recommendation that differs from the AI recommendation SHALL require a reason code. If it differs by at least the tenant's override threshold (seeded as ₱50,000), or flips approve/decline, it SHALL be flagged as an override above threshold.

#### Scenario: Request information without items
- **GIVEN** the owning officer on a case in Review
- **WHEN** the request dialog is submitted with no item ticked
- **THEN** a red inline error "Pick at least one item to request." is shown and the case does not change

#### Scenario: Override without reason
- **GIVEN** the recommend dialog on a case whose AI recommendation is approve ₱150,000
- **WHEN** a counter-offer different from the AI amount is submitted without a reason code
- **THEN** the dialog shows a red inline error and does not submit

#### Scenario: Recommendation sent
- **GIVEN** the recommend dialog on a case whose AI recommendation is approve ₱150,000
- **WHEN** a counter-offer of ₱90,000 is submitted with a reason code
- **THEN** the case moves to Approval and history records the counter-offer as an override above the ₱50,000 threshold with its reason

### Requirement: Approver decisions enforce segregation and authority
An approver SHALL be able to approve, return or decline a case in Approval. Approving SHALL be refused when the approver made the recommendation. A case above the approver's authority in the tenant approval matrix (seeded as ₱1,000,000, grades A–C) SHALL be routed to credit committee. Approval SHALL show the monthly repayment and move the case to Offer.

#### Scenario: Approving own recommendation
- **GIVEN** the recommender is the current user
- **WHEN** Approve is selected
- **THEN** the action is refused with "You recommended this case. A different approver must decide it." and the block is recorded in history

#### Scenario: Above authority
- **GIVEN** a recommendation above the seeded ₱1,000,000 authority, or a grade outside A–C
- **WHEN** Approve is selected
- **THEN** a dialog offers "Route to committee", which moves the case to Committee

#### Scenario: Approve within authority
- **GIVEN** a ₱150,000 / 24-month recommendation by another user, at grade B
- **WHEN** Approve is selected and confirmed
- **THEN** the dialog shows the monthly repayment, and the case moves to Offer with the approval in history

#### Scenario: Return to officer
- **GIVEN** a case in Approval
- **WHEN** "Return to officer" is selected
- **THEN** the case goes back to Review, owned by the recommender

#### Scenario: Decline
- **GIVEN** a case in Approval with an approve recommendation
- **WHEN** Decline is confirmed with a reason code
- **THEN** the case moves to Declined and the reason is recorded in history

### Requirement: Simulated decision on new applications
Submitting an assisted or file-intake application SHALL run the simulated decision pipeline using tenant configuration, in this order:
1. policy knockouts;
2. score;
3. product decision bands.

The decision summary SHALL say that the pipeline is simulated.

#### Scenario: Auto-approved case
- **GIVEN** the kill switch is off, the bureau is available, and an assisted personal loan of ₱100,000 for an applicant with no knockouts, a bureau score that yields 700 or more, and a debt-to-income ratio under the configured limit
- **WHEN** it is submitted
- **THEN** the case is auto-approved to Offer and its decision summary is labelled simulated

### Requirement: Manual review fallback
With the kill switch on, or during a simulated bureau outage, a new application that passes the policy knockouts SHALL go to manual review instead of being auto-decided. A knockout still declines, as in the prototype.

#### Scenario: Kill switch routes to review
- **GIVEN** the kill switch is on
- **WHEN** an assisted application is submitted
- **THEN** the new case is in Review with history noting automation is paused

#### Scenario: Bureau outage routes to review
- **GIVEN** the simulated bureau outage drill is on
- **WHEN** an assisted application is submitted
- **THEN** the new case is in Review with history noting the bureau was unavailable

### Requirement: Decision record is reproducible
Each decision SHALL record its inputs, rule-set version, model version and outcome in the case history and decision summary. That record SHALL NOT change afterwards.

#### Scenario: Reproducible record
- **GIVEN** an auto-decided case
- **WHEN** its decision summary is opened
- **THEN** it shows the rule-set version, model version, score, band and outcome used

#### Scenario: Record unchanged by later actions
- **GIVEN** an auto-referred case
- **WHEN** an officer recommends an override and an approver approves it
- **THEN** the original decision record's inputs, versions and outcome are unchanged, and the override is recorded separately

### Requirement: Assisted application and intake
Branch and loan officers SHALL be able to:
- create an assisted application, with ID scan, verification, upload and money-formatted amount and income fields;
- resume a saved draft;
- process email and file intake items into cases.

Required fields SHALL show red inline errors.

#### Scenario: Missing required field
- **GIVEN** a branch officer on the assisted application
- **WHEN** the assisted application is submitted with the amount empty
- **THEN** the amount field is marked in red with an inline message and no case is created

#### Scenario: Money formatting
- **GIVEN** the assisted application's amount field
- **WHEN** 250000 is typed into an amount field
- **THEN** it displays as "250,000.00" on blur, with a ₱ prefix

### Requirement: Closing and maker-checker booking
Loan operations SHALL generate documents and send them for e-signature, then submit a signed case for booking. Each booking submission SHALL get one idempotency key. Booking SHALL complete only when a loan operations supervisor approves it as checker, and the checker SHALL NOT be the person who made the booking. A simulated core timeout SHALL move the case to booking exceptions. From there it can be retried with the same key.

#### Scenario: Duplicate submit
- **GIVEN** a case already submitted for checking
- **WHEN** booking is submitted again
- **THEN** the second submit is refused with "Already submitted. Duplicate blocked."

#### Scenario: Maker cannot check
- **GIVEN** the maker is the current user
- **WHEN** they try to approve the booking as checker
- **THEN** it is refused and the attempt is recorded in history

#### Scenario: Core timeout and retry
- **GIVEN** the core booking timeout drill is on
- **WHEN** the supervisor approves a booking
- **THEN** the case appears in Booking exceptions with the error. Retry books it with the same idempotency key and shows the new loan number

### Requirement: Reports
Officers, approvers, credit risk and compliance SHALL see the origination funnel, turnaround and SLA, and decisioning dashboards. Credit risk and compliance SHALL also see the regulatory extracts. Every chart SHALL use the single accent colour.

#### Scenario: Dashboard opens
- **GIVEN** credit risk is signed in
- **WHEN** credit risk opens the decisioning dashboard
- **THEN** it shows the straight-through and override rates, the approve, refer and decline mix, the top referral triggers and automation by product, with all bars in the accent colour

### Requirement: Regulatory extract validation
Credit risk SHALL be able to generate the monthly credit bureau (CIC) file. A file with validation errors SHALL NOT be markable as submitted until it is fixed and regenerated. Each step SHALL be audit-logged.

#### Scenario: File with errors
- **GIVEN** credit risk on Regulatory extracts
- **WHEN** the Nov 2026 CIC file is generated
- **THEN** it shows 2 validation errors, Mark submitted is disabled, and "Fix and regenerate" is offered

#### Scenario: Fixed file submitted
- **GIVEN** the regenerated file with 0 errors
- **WHEN** Mark submitted is selected
- **THEN** the file shows as submitted with today's date and the audit log records it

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

### Requirement: Tenant configuration screens
Credit risk and compliance SHALL see the configuration screens their role is granted: products and campaigns; workflows, approval matrix, templates and notifications; decisioning; AI models (behind the AI flag); integrations, users and tenant settings.

#### Scenario: Read-only configuration
- **GIVEN** compliance is signed in
- **WHEN** the workflows, templates, notifications or users screen is opened
- **THEN** the configuration is shown with no edit or publish control

#### Scenario: Credit risk edits the approval matrix
- **GIVEN** credit risk on the approval matrix
- **WHEN** an authority level's amount limit is edited and saved
- **THEN** the matrix's shared version increments at once and the audit log records who changed it

#### Scenario: Templates are view-only here
- **GIVEN** compliance opens a template's detail page (the only role here templates is granted to)
- **WHEN** the page renders
- **THEN** the merge-field body is shown with no insert buttons, Save, Discard or Delete control, and the live preview still renders with sample case data

### Requirement: Which configuration changes are editable in this app
Product parameters, the rule set, the approval matrix, the kill switch and automation modes SHALL be changeable, by credit risk. Documents and templates SHALL be viewable in full detail, including its live preview, but not editable here — editing is the admin console's. Every other configuration screen SHALL be read-only, with no publish path.

#### Scenario: Matrix edit is credit-risk-only here
- **GIVEN** the approval matrix screen
- **WHEN** it is opened by any role other than credit risk
- **THEN** no edit control is shown, only the published values

#### Scenario: Matrix version here is independent of the admin console's
- **GIVEN** credit risk edits an authority level here
- **WHEN** the same level is later viewed in the admin console
- **THEN** the admin console shows its own, unaffected version — per ADR-0003/0005, the two apps keep independent mock stores

### Requirement: Credit risk drafts and submits configuration changes for review
Product parameter and rule-set changes SHALL follow draft, then submit for review, by credit risk. Approving and publishing a submitted draft is the administrator's action and SHALL happen only in the admin console — the control SHALL NOT be enabled here for anyone, including the draft's own author. The UI SHALL state that the administrator publishes it there, and that this check is simulated on the client until the API enforces it.

#### Scenario: Submitted draft has no publish control here
- **GIVEN** a draft rule set submitted for review
- **WHEN** the submitted draft is viewed in this app, by its own author or by any other staff-console role
- **THEN** no "Approve and publish" control is shown here; a note states the administrator publishes it in the admin console

#### Scenario: Invalid product draft
- **GIVEN** a product draft whose auto-approval limit exceeds its maximum amount
- **WHEN** it is submitted for review
- **THEN** it is refused with "The auto-approval limit can’t exceed the maximum amount."

### Requirement: Kill switch is a single-user control
Per PRD story AIS-7, credit risk SHALL, from the AI models screen's automation controls, turn the global kill switch on or off with one confirmation and set each product's automation mode (live, shadow, off), with no second sign-off. Turning it on SHALL state that applications already decided are unaffected. Both directions SHALL be audit-logged with who and when.

#### Scenario: Kill switch on
- **GIVEN** credit risk on AI models
- **WHEN** "Turn kill switch on" is confirmed
- **THEN** the dialog has stated that decided applications are unaffected, it takes effect at once, and the audit log records who turned it on

#### Scenario: Kill switch off
- **GIVEN** the kill switch is on
- **WHEN** credit risk confirms "Turn kill switch off"
- **THEN** automated decisions resume and the audit log records who turned it off

#### Scenario: Other roles cannot toggle
- **GIVEN** compliance on AI models
- **WHEN** the kill switch control is shown
- **THEN** it is disabled

### Requirement: Simulated state is per browser and resettable
The console SHALL keep simulated changes in the browser so they survive reloads. It SHALL offer "Reset demo data" with a confirmation, which restores the seed data and keeps the user signed in. Every simulated record SHALL carry a tenant identifier.

#### Scenario: Reset
- **GIVEN** a signed-in user who has changed cases and configuration
- **WHEN** Reset demo data is confirmed
- **THEN** all cases and configuration return to the seed state and the user stays signed in

### Requirement: Real applications show SLA status and offer info-request actions
The real applications list and detail screens SHALL show hours left against SLA where one applies, visually flagging a breached (negative) or near-breach (2 hours or less) application. The detail screen SHALL offer a Request Information action (officer role, `Review` stage) and a Mark Resolved action (officer role, `Info requested` stage).

#### Scenario: Breached application is visually flagged
- **GIVEN** an application whose SLA hours left is negative
- **WHEN** it appears in the list or detail screen
- **THEN** it is visually flagged as breached

#### Scenario: Officer requests information from the detail screen
- **GIVEN** an officer viewing a `Review`-stage application
- **WHEN** they submit a Request Information action with at least one checklist item and a message
- **THEN** the application moves to `Info requested` and the screen reflects the new stage and SLA

#### Scenario: Officer marks a request resolved
- **GIVEN** an officer viewing an `Info requested` application
- **WHEN** they select Mark Resolved
- **THEN** the application moves back to `Review`

### Requirement: Real application detail offers a recommend action to the owning officer
The real application detail screen SHALL offer a Recommend action to the owning officer, visible only while the application is in the `Review` stage: choosing approve, counter-offer, or decline, with a reason code required whenever the choice differs from the AI's own shown recommendation.

#### Scenario: Owning officer sees the recommend action
- **GIVEN** the owning officer viewing a real `Review`-stage application
- **WHEN** the detail screen renders
- **THEN** the Recommend action is shown, along with the AI's own recommended decision and amount

#### Scenario: Submitting a differing recommendation without a reason is refused
- **GIVEN** the recommend form on a case whose AI recommendation is approve at a shown amount
- **WHEN** a different amount is submitted with no reason code
- **THEN** an inline error is shown and the form does not submit

#### Scenario: A non-owning staff user does not see the recommend action
- **GIVEN** a staff user who is not the owning officer, viewing the same `Review`-stage application
- **WHEN** the detail screen renders
- **THEN** the Recommend action is not shown

### Requirement: Real application detail shows the AI recommendation distinct from the final decision
The real application detail screen SHALL show the AI's own implicit recommendation (decision and amount) in its own section, separate from the decision record's reason chips, and SHALL show a Final decision section (who decided it, when, and the reason if declined) only once the application has actually been decided.

#### Scenario: AI recommendation shown before any decision
- **GIVEN** a `Review`- or `Approval`-stage application
- **WHEN** the detail screen renders
- **THEN** the AI recommendation section shows its recommended decision and amount, and no Final decision section is shown

#### Scenario: Final decision shown once decided
- **GIVEN** an application in `Offer` or `Declined`
- **WHEN** the detail screen renders
- **THEN** a Final decision section shows who decided it, when, and the reason code if declined, separate from the AI recommendation section

### Requirement: Real application detail shows a document checklist
The real application detail screen SHALL show the application's document checklist with each item's status, including any closing-document signing status (Sent for signature, Signed, Acknowledged) once the borrower has accepted their offer. An officer SHALL be able to upload a document for a Missing item and verify a Received item from this screen; closing-document signing states are read-only here - signing is a borrower-only action.

#### Scenario: Officer uploads and verifies from the detail screen
- **GIVEN** an officer viewing a real application's detail screen
- **WHEN** they upload a document for a Missing item, then verify it once Received
- **THEN** the checklist shows the item as Verified without leaving the screen

#### Scenario: A non-officer sees the checklist read-only
- **GIVEN** a staff user who is not an officer, viewing a real application's detail screen
- **WHEN** the screen renders
- **THEN** the checklist is shown but no upload or verify action is offered

#### Scenario: Closing-document signing states show read-only
- **GIVEN** staff viewing a real application's detail screen once the borrower has accepted their offer
- **WHEN** the screen renders
- **THEN** the closing-document checklist items show their Sent for signature, Signed, or Acknowledged status, with no staff action offered for them

### Requirement: Real segregation of duties screen
The console SHALL offer a real (non-simulated) segregation-of-duties screen, reading from `apps/api`, distinct from the existing simulated `/compliance/audit` screen. It SHALL be reachable only by the compliance role and SHALL list every real blocked self-approval attempt and every real clean maker-checker pair.

#### Scenario: Compliance opens the real segregation-of-duties screen
- **GIVEN** a signed-in compliance user
- **WHEN** they open the real segregation-of-duties screen
- **THEN** the screen shows real blocked attempts and real clean maker-checker pairs

#### Scenario: A non-compliance user does not see the real segregation-of-duties screen
- **GIVEN** a staff user who is not compliance
- **WHEN** they open the console's navigation
- **THEN** the real segregation-of-duties route is not offered, and a direct request for it is refused

### Requirement: Real application detail shows bank statement analysis
The real application detail screen SHALL offer an officer an upload action for a bank statement while the application is `Info requested` with "Bank statements, last 3 months" pending, and SHALL show the resulting simulated analysis (verified monthly salary credit, months of coverage, recurring obligations, average daily balance, returned-items count, and a recommended amount) once it has run, visible before the officer recommends a decision.

#### Scenario: Officer uploads a bank statement and sees the analysis
- **GIVEN** an officer viewing a real application in `Info requested` with a bank statement pending
- **WHEN** they upload a valid bank statement file
- **THEN** the analysis renders on the same screen without navigating away

#### Scenario: A non-officer does not see the upload action
- **GIVEN** a staff user who is not an officer, viewing the same application
- **WHEN** the screen renders
- **THEN** no bank-statement upload action is offered

### Requirement: Real branch-assisted application screen
The console SHALL offer a real branch-assisted application screen, reachable by the branch and officer roles, capturing a walk-in customer's identity (email, name, age) plus the same loan-request and consent fields the digital channel's own submission uses, submitting through the real branch-assisted endpoint. This screen is distinct from the existing simulated assisted-application screen (own prototype scope: OCR, customer lookup, mismatch flagging), unaffected by this requirement.

#### Scenario: Officer submits a new walk-in customer's application
- **GIVEN** a signed-in officer on the real branch-assisted application screen
- **WHEN** they fill in the customer's identity, loan request, and all three consents, and submit
- **THEN** the real application is created and the officer is taken to its real detail view

#### Scenario: Missing consent is refused inline
- **GIVEN** a signed-in officer on the real branch-assisted application screen with a consent left unchecked
- **WHEN** they attempt to submit
- **THEN** the screen shows an inline error naming the missing requirement and sends no request

#### Scenario: Server refusal is shown inline
- **GIVEN** a signed-in officer submitting a request the server rejects (e.g. an amount outside the product's limits)
- **WHEN** the server responds with a refusal
- **THEN** the screen shows that refusal's message inline, without navigating away

#### Scenario: Non-branch, non-officer roles do not see the screen
- **GIVEN** a signed-in staff user who is neither branch nor officer
- **WHEN** they view the console's navigation
- **THEN** the real branch-assisted application screen does not appear, and opening its route directly is refused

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

### Requirement: Real application detail shows bureau/relationship data and a masked, revealable government ID
The real application detail screen SHALL show the borrower's bureau score, trade lines, utilisation, delinquencies, deposit balance, monthly inflows, and existing-loans count, alongside the government ID masked by default. A "Reveal" action SHALL show the real, unmasked ID for the remainder of that page view.

#### Scenario: Staff views bureau and relationship data
- **GIVEN** a staff user viewing a real application's detail
- **WHEN** the screen renders
- **THEN** it shows the borrower's bureau score, trade lines, utilisation, delinquencies, deposit balance, monthly inflows, and existing-loans count

#### Scenario: The government ID is masked by default
- **GIVEN** a staff user viewing a real application's detail
- **WHEN** the screen renders
- **THEN** the government ID shows masked

#### Scenario: Selecting Reveal shows the real value
- **GIVEN** a staff user viewing a real application's detail with the government ID masked
- **WHEN** they select "Reveal"
- **THEN** the real, unmasked value is shown for the rest of that page view

#### Scenario: A failed reveal shows an inline error
- **GIVEN** a staff user viewing a real application's detail with the government ID masked
- **WHEN** they select "Reveal" and the request fails
- **THEN** an inline error is shown and the page does not crash

### Requirement: Real work-queues screen shows real KPI tiles
The real work-queues screen SHALL show KPI tiles for the staff user's own queue count, the team queue count, the count of team-queue cases past their SLA, and the tenant's bank-wide count of open applications, computed from real data via a dedicated endpoint, never hardcoded.

#### Scenario: KPI tiles reflect real data
- **GIVEN** a signed-in staff user with real applications in various stages and ownership across their tenant
- **WHEN** the real work-queues screen renders
- **THEN** each KPI tile shows the real, current count for their tenant, not a fixed placeholder value

#### Scenario: KPI tiles degrade silently when the counts endpoint fails
- **GIVEN** the real work-queues screen's list of applications has already loaded
- **WHEN** the separate queue-counts request fails
- **THEN** the KPI tiles are simply not shown, and the application list itself is unaffected

### Requirement: Real decisioning-status visibility on the Decisioning dashboard
The Decisioning dashboard SHALL show the tenant's real, current kill-switch and bureau-down state - not a simulated or static value - via a real, read-only API call. Officer, approver, risk and compliance staff SHALL be able to read this state; the tenant administrator SHALL NOT (that surface stays reachable only through `GET /tenant-config`, which requires the delegated-authority fields this endpoint omits).

#### Scenario: Kill switch on is shown for real
- **GIVEN** the tenant administrator has turned the real kill switch on from the admin console
- **WHEN** a risk, officer, approver or compliance staff member opens the Decisioning dashboard
- **THEN** the dashboard shows a kill-switch-on warning and marks every product's status as kill-switch-on, sourced from the real tenant-config state

#### Scenario: Bureau outage is shown for real and distinctly from the kill switch
- **GIVEN** the real bureau-down flag is on and the kill switch is off
- **WHEN** a risk, officer, approver or compliance staff member opens the Decisioning dashboard
- **THEN** the dashboard shows a bureau-unavailable warning, distinct from the kill-switch warning, sourced from the real tenant-config state

#### Scenario: Clear state shows no warning
- **GIVEN** both the real kill switch and the real bureau-down flag are off
- **WHEN** a risk, officer, approver or compliance staff member opens the Decisioning dashboard
- **THEN** no kill-switch or bureau-outage warning is shown, and each product's status reflects its real automation mode

#### Scenario: The endpoint is scoped narrower than the full tenant-config surface
- **GIVEN** a tenant administrator session
- **WHEN** the administrator calls the decisioning-status endpoint directly
- **THEN** the request is refused, since this endpoint is for the staff roles listed above, not the admin-only full tenant-config surface
