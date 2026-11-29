# application-intake Specification

## Purpose

Captures a borrower's loan application for real in `apps/api`: validates it, runs the decision pipeline, and persists the application and its immutable decision record so every later epic (work queues, approvals, documents, booking) has something real to work against.

## Requirements

### Requirement: Submitting an application validates required fields and consents
The API SHALL reject a submission missing a required field (product, amount, tenor, income) or any of the three consents (credit check, data processing, terms), returning a specific error naming what is missing, and SHALL NOT persist a rejected submission.

#### Scenario: Missing consent
- **GIVEN** a submission with all fields valid but one consent unchecked
- **WHEN** it is submitted
- **THEN** the API rejects it, naming the missing consent, and creates no application

#### Scenario: Amount outside the product's limits
- **GIVEN** a submission with an amount outside the product's configured min/max
- **WHEN** it is submitted
- **THEN** the API rejects it with the product's actual limits in the error, and creates no application

### Requirement: Consent is captured with full provenance
Each of the three consents SHALL be stored as a separate, individually timestamped record carrying the terms version in force at capture time and the channel it was captured on, not one blanket flag.

#### Scenario: Consent records are queryable per application
- **GIVEN** a successfully submitted application
- **WHEN** its consent records are read
- **THEN** each of the three consents has its own timestamp, terms version, and channel stored

#### Scenario: Digital submission records the digital channel
- **GIVEN** a borrower submitting their own application through the digital channel
- **WHEN** the submission succeeds
- **THEN** each of its consent records carries the digital channel

#### Scenario: Branch-assisted submission records the branch channel
- **GIVEN** a branch officer submitting a branch-assisted application
- **WHEN** the submission succeeds
- **THEN** each of its consent records carries the branch channel

### Requirement: A duplicate open application is blocked
A new submission for the same borrower and product SHALL be rejected, naming the existing application, whenever that borrower already has an application for that product in any stage other than Disbursed, Declined, or Withdrawn.

#### Scenario: Second application for the same product while one is open
- **GIVEN** a borrower with an open personal-loan application
- **WHEN** they submit a second personal-loan application
- **THEN** the API rejects it, naming the existing application, and creates no second one

#### Scenario: A new application is allowed once the prior one is closed
- **GIVEN** a borrower whose only prior application for a product is Disbursed, Declined, or Withdrawn
- **WHEN** they submit a new application for that product
- **THEN** the API accepts it

#### Scenario: An application awaiting approval still counts as open
- **GIVEN** a borrower whose application has been recommended and is in the `Approval` stage
- **WHEN** they submit a second application for the same product
- **THEN** the API rejects it, naming the existing application

#### Scenario: An application awaiting or undergoing booking still counts as open
- **GIVEN** a borrower with an application in `Pending checker` stage for a product
- **WHEN** they submit a second application for that product
- **THEN** the API rejects it, naming the existing application, and creates no second one

### Requirement: Every submission runs the automated decision pipeline
A validated, non-duplicate submission SHALL run the decision pipeline (policy knockouts, then score, then the product's decision bands) and persist the application with the resulting outcome (approve, refer, or decline) and an immutable decision record (inputs, rule-set version, model version, outcome).

#### Scenario: Auto-approved submission
- **GIVEN** a submission that clears every knockout and scores above the product's approve band
- **WHEN** it is submitted
- **THEN** the application is persisted with outcome `approve` and a decision record capturing the score, rule-set version and model version

#### Scenario: Referred submission
- **GIVEN** a submission that clears every knockout but trips a referral trigger (for example amount above the product's auto-approval limit)
- **WHEN** it is submitted
- **THEN** the application is persisted with outcome `refer` and the decision record names the trigger

#### Scenario: Declined submission
- **GIVEN** a submission that fails a policy knockout
- **WHEN** it is submitted
- **THEN** the application is persisted with outcome `decline`, no score is computed, and the decision record names the failed knockout

#### Scenario: Decision record is immutable
- **GIVEN** a persisted application and its decision record
- **WHEN** the application's stage changes later (by a future epic's own actions)
- **THEN** the stored decision record's inputs, versions and outcome are unchanged

### Requirement: Every application and consent record carries a tenant identifier
Every row this capability writes SHALL carry the tenant identifier, even in this single-tenant phase.

#### Scenario: Tenant identifier present on every write
- **GIVEN** a successfully submitted application
- **WHEN** the application and its consent records are read back
- **THEN** every row carries the tenant identifier of the submitting borrower's account

### Requirement: Application service outage degrades to a clear, safe failure
When the application service is unreachable or errors unexpectedly, the API SHALL return a distinct, identifiable failure rather than a generic error, and SHALL NOT partially persist a submission.

#### Scenario: Submission attempted during an outage
- **GIVEN** the application store's database or process is unavailable
- **WHEN** a submission is attempted
- **THEN** the API responds with a distinct "application service unavailable" failure and creates no application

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

### Requirement: Staff can view a single application's full decision record
A staff user SHALL be able to retrieve one application belonging to their own tenant, including its full decision record (score, grade, probability of default, rule-by-rule results, reasons, outcome, trigger, rule-set version, model version), its consent records, a synthesized, newest-first activity history of the actions currently reflected on the application's own stored fields (submission, each consent capture, pick, recommendation, decision), and the borrower's bureau-detail and internal-relationship profile (bureau score, trade lines, utilisation, delinquencies, deposit balance, monthly inflows, existing loans) alongside a masked government ID. The history reflects only data currently retained on the application's own row; an action whose fields were since overwritten or cleared by a later action (for example, a pick once the case has been recommended, an information request that has since been resolved, or a recommendation superseded by a return-and-re-recommend cycle) SHALL NOT appear once that data is gone.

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

#### Scenario: Staff sees bureau and relationship data alongside the decision
- **GIVEN** a staff user and an application in their own tenant
- **WHEN** they request that application's detail
- **THEN** the response includes the borrower's bureau score, trade lines, utilisation, delinquencies, deposit balance, monthly inflows, and existing-loans count

#### Scenario: The government ID is masked by default
- **GIVEN** a staff user and an application in their own tenant
- **WHEN** they request that application's detail
- **THEN** the response includes the government ID masked in the exact format `•••• •••• 1234`, with only the last 4 characters visible

### Requirement: Staff can reveal a borrower's unmasked government ID, audit-logged
A staff user who can already view an application's detail SHALL be able to retrieve that application's borrower's real, unmasked government ID. Every reveal attempt SHALL be recorded in the audit log against the acting staff member and the application id, regardless of success. The audit entry SHALL NOT include the government ID's value.

#### Scenario: Staff reveals the government ID
- **GIVEN** a staff user and an application in their own tenant
- **WHEN** they request that application's government ID
- **THEN** the response includes the real, unmasked ID, and the audit log records the reveal against the acting staff member and the application id, with no ID value in the entry

#### Scenario: Staff cannot reveal another tenant's application's government ID
- **GIVEN** a staff user in tenant "kalinaw" and an application belonging to a different tenant
- **WHEN** they request that application's government ID
- **THEN** the request is refused the same way a missing application would be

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

### Requirement: Approval is refused above the approver's delegated authority
Approving a recommendation whose amount exceeds the approver's tenant-configured amount limit, or whose decision grade is outside the approver's tenant-configured allowed grades, SHALL be refused with a specific error naming the limit, rather than approved or routed anywhere else. The limit and allowed grades SHALL be tenant configuration, not a hardcoded value.

#### Scenario: Amount above the approver's limit
- **GIVEN** an `Approval`-stage application whose recommended amount is above the approver's tenant-configured limit
- **WHEN** the approver attempts to approve it
- **THEN** the request is refused, naming the limit, and the application stays in `Approval`

#### Scenario: Grade outside the approver's allowed grades
- **GIVEN** an `Approval`-stage application whose decision grade is not one of the approver's tenant-configured allowed grades
- **WHEN** the approver attempts to approve it
- **THEN** the request is refused and the application stays in `Approval`

#### Scenario: Raising the limit immediately allows a previously-refused amount
- **GIVEN** an application whose recommended amount was above the approver's limit
- **WHEN** a tenant administrator raises the limit above that amount
- **THEN** the approver can now approve that same application without any other change

### Requirement: Declining requires a reason code from a fixed list
A decline SHALL require a reason code from the seeded, fixed list of decline reasons; a missing or invalid code SHALL be refused, naming the valid codes.

#### Scenario: Missing reason code
- **GIVEN** an `Approval`-stage application
- **WHEN** the approver attempts to decline it with no reason code
- **THEN** the request is refused, naming the valid reason codes, and the application stays in `Approval`

#### Scenario: Invalid reason code
- **GIVEN** an `Approval`-stage application
- **WHEN** the approver attempts to decline it with a reason code not in the seeded list
- **THEN** the request is refused and the application stays in `Approval`

### Requirement: Staff can filter the applications list by queue
A staff user SHALL be able to filter the applications list to their own assigned applications (`mine`), or to unassigned `Review`-stage applications (`unassigned`); omitting the filter SHALL return every application for their tenant regardless of assignee.

#### Scenario: My queue
- **GIVEN** a staff user with two assigned applications and one unassigned application in their tenant
- **WHEN** they request the list filtered to `mine`
- **THEN** only the two applications assigned to them are returned

#### Scenario: Unassigned queue
- **GIVEN** a tenant with one unassigned `Review`-stage application and one assigned `Review`-stage application
- **WHEN** a staff user requests the list filtered to `unassigned`
- **THEN** only the unassigned `Review`-stage application is returned

### Requirement: An officer can pick an unassigned referred application
An officer SHALL be able to claim ownership of an unassigned, `Review`-stage application in their own tenant. Picking an application that is not `Review`-stage, not in their tenant, or already assigned SHALL be refused.

#### Scenario: Picking an unassigned application
- **GIVEN** an unassigned `Review`-stage application
- **WHEN** an officer picks it
- **THEN** the application is assigned to that officer, with the time recorded

#### Scenario: Picking an already-assigned application
- **GIVEN** a `Review`-stage application already assigned to another officer
- **WHEN** a different officer attempts to pick it
- **THEN** the request is refused and the original assignment is unchanged

#### Scenario: Two officers racing to pick the same application
- **GIVEN** an unassigned `Review`-stage application
- **WHEN** two officers attempt to pick it at the same time
- **THEN** exactly one succeeds and the other is refused

### Requirement: Every application reports time left against its stage SLA
Every application in a stage with a seeded SLA duration SHALL report the hours remaining in its current stage, computed from when it entered that stage; a stage with no seeded SLA SHALL report no SLA value.

#### Scenario: Hours left for a Review-stage application
- **GIVEN** an application in the `Review` stage
- **WHEN** it is read back
- **THEN** the response includes the hours remaining against `Review`'s seeded SLA duration

#### Scenario: No SLA for a terminal stage
- **GIVEN** an application in `Offer`, `Declined`, `Disbursed`, or `Withdrawn`
- **WHEN** it is read back
- **THEN** the response reports no SLA value

### Requirement: An officer can request information from the borrower
An officer SHALL be able to move a `Review`-stage application they can act on to `Info requested`, recording a checklist of requested items (from a seeded list) and a message. The application's SLA timer SHALL reset to the seeded `Info requested` duration.

#### Scenario: Requesting information
- **GIVEN** a `Review`-stage application
- **WHEN** an officer requests information with at least one checklist item and a message
- **THEN** the application moves to `Info requested`, storing the items and message, with a fresh SLA window

#### Scenario: Requesting information with no items
- **GIVEN** a `Review`-stage application
- **WHEN** an officer attempts to request information with no checklist items selected
- **THEN** the request is refused and the application stays in `Review`

### Requirement: An officer can mark an information request resolved
An officer SHALL be able to move an `Info requested` application back to `Review`, clearing the stored request. This stands in for a real borrower response until document upload exists for real.

#### Scenario: Marking a request resolved
- **GIVEN** an application in `Info requested`
- **WHEN** an officer marks it resolved
- **THEN** the application moves back to `Review` and the stored checklist and message are cleared

#### Scenario: Resolving an application not awaiting information
- **GIVEN** an application not in `Info requested`
- **WHEN** an officer attempts to mark it resolved
- **THEN** the request is refused

### Requirement: An officer can recommend a decision on a referred application
The owning officer of a `Review`-stage application SHALL be able to recommend approve, a counter-offer (a different amount and/or tenor), or decline, moving the application to `Approval`, with an optional free-text note for the approver.

#### Scenario: Recommending moves the application to Approval
- **GIVEN** a `Review`-stage application owned by the officer
- **WHEN** they recommend a decision
- **THEN** the application moves to `Approval`, recording the recommendation

#### Scenario: Only the owning officer can recommend
- **GIVEN** a `Review`-stage application assigned to a different officer
- **WHEN** another officer attempts to recommend a decision
- **THEN** the request is refused

### Requirement: A recommendation differing from the AI is classified and requires a reason
A recommendation that differs from the AI's own implicit recommendation (derived from the decision record) in decision or amount/tenor SHALL require a reason code from a fixed seeded list; recommending without one when it differs SHALL be refused. A difference of at least the seeded override threshold (₱50,000), or a decision that flips approve to decline or vice versa, SHALL be classified as an override above threshold; a smaller difference SHALL be classified below threshold.

#### Scenario: Recommending within the AI recommendation needs no reason
- **GIVEN** a `Review`-stage application owned by the officer
- **WHEN** they recommend approve at the AI's own recommended amount and tenor
- **THEN** the application moves to `Approval` with no reason code required

#### Scenario: Recommending a counter-offer without a reason is refused
- **GIVEN** a `Review`-stage application whose AI recommendation is to approve a given amount
- **WHEN** the owning officer recommends a different amount with no reason code
- **THEN** the request is refused and the application stays in `Review`

#### Scenario: An override at or above the threshold is flagged above threshold
- **GIVEN** a `Review`-stage application whose AI-recommended amount is ₱150,000
- **WHEN** the owning officer recommends ₱90,000 with a reason code
- **THEN** the application moves to `Approval`, recording the recommendation as an override above the ₱50,000 threshold with its reason code

#### Scenario: A decision flip is always flagged above threshold regardless of amount
- **GIVEN** a `Review`-stage application whose AI recommendation is approve
- **WHEN** the owning officer recommends decline with a reason code
- **THEN** the application moves to `Approval`, recording the recommendation as an override above threshold

### Requirement: An approver can return a recommended application to the officer
An approver SHALL be able to return an `Approval`-stage application to `Review`, clearing its recommendation and reassigning it to the officer who made the recommendation.

#### Scenario: Returning a recommended application
- **GIVEN** an `Approval`-stage application
- **WHEN** an approver returns it
- **THEN** the application moves back to `Review`, its recommendation is cleared, and it is reassigned to the recommending officer

### Requirement: The decision record exposes the AI's implicit recommendation and the final decided outcome
An application's detail SHALL include the AI's own implicit recommendation (approve at a capped amount, derived from the stored decision record, for any referred or approved outcome) alongside the actual final outcome once decided (who decided it, when, and the declined reason code if declined), so the two are never conflated.

#### Scenario: AI recommendation shown for a referred application
- **GIVEN** a `Review`-stage application with a referred decision record
- **WHEN** its detail is read
- **THEN** the response includes the AI's implicit recommended decision and capped amount, distinct from the stored decision's own `outcome` field

#### Scenario: Final decision shown once decided
- **GIVEN** an application that has moved to `Offer` or `Declined`
- **WHEN** its detail is read
- **THEN** the response includes who decided it, when, and (for a decline) the reason code, alongside the unchanged original decision record

### Requirement: A kill switch and bureau-down flag can be toggled and take effect immediately
A tenant administrator SHALL be able to toggle a kill switch and a bureau-down flag for the tenant. Once toggled, every new application submitted afterward SHALL be affected; an application already decided before the toggle SHALL be unaffected.

#### Scenario: Turning the kill switch on routes new applications to refer
- **GIVEN** the kill switch is off and a product's automation is live
- **WHEN** a tenant administrator turns the kill switch on and a new application is submitted
- **THEN** the application is referred, with the reason stating the kill switch is on

#### Scenario: An application already decided is unaffected by a later toggle
- **GIVEN** an application already decided before the kill switch is turned on
- **WHEN** the kill switch is turned on afterward
- **THEN** that application's own decision record is unchanged

### Requirement: A borrower can list their own applications
A signed-in borrower SHALL be able to retrieve their own applications for their tenant, in a plain, borrower-appropriate shape: id, product, amount, tenor, stage, plain-language outcome where applicable, decline reason code (if declined), and submission date. Internal fields the staff-facing shapes carry (score, grade, rule-by-rule results, rule-set/model version, reviewer id) SHALL NOT be included.

#### Scenario: Borrower lists their own applications
- **GIVEN** a signed-in borrower with one or more real applications
- **WHEN** they request their own applications
- **THEN** the response includes each one, scoped to their own tenant and their own borrower id, with only the borrower-appropriate fields

#### Scenario: A borrower never sees another borrower's application
- **GIVEN** two borrowers in the same tenant, each with their own application
- **WHEN** one borrower requests their own applications
- **THEN** the response never includes the other borrower's application

#### Scenario: Staff cannot use the borrower-scoped endpoint
- **GIVEN** a staff-role session
- **WHEN** they call the borrower-scoped applications endpoint
- **THEN** the request is refused

### Requirement: An approver can see real summary stats for their approvals queue
An approver SHALL be able to retrieve summary stats for their tenant's approval work: the count of applications currently waiting in `Approval` stage, the count decided today, the count of overrides decided this week, and the median time from recommendation to decision this week. Stats SHALL be computed from real, persisted application data, never simulated or hardcoded.

#### Scenario: Approver retrieves approval queue stats
- **GIVEN** a signed-in approver with real applications in various stages and decision histories
- **WHEN** they request their approval queue stats
- **THEN** the response reflects the real, current counts and median, scoped to their tenant

#### Scenario: Staff who are not approvers cannot use the stats endpoint
- **GIVEN** a non-approver staff-role session
- **WHEN** they call the approval queue stats endpoint
- **THEN** the request is refused

### Requirement: An approver can preview the monthly repayment before approving
An approver SHALL be able to retrieve the monthly repayment a pending recommendation would produce, without committing a decision. The preview SHALL use the same calculation the real decide action itself uses, so the previewed figure always matches what approving actually produces.

#### Scenario: Approver previews the repayment for a recommended application
- **GIVEN** an application in `Approval` stage with a recommendation
- **WHEN** an approver requests the repayment preview
- **THEN** the response shows the monthly repayment that would result from approving, and the application's own stage and recommendation are unchanged

#### Scenario: Preview is refused for an application with no pending recommendation
- **GIVEN** an application not in `Approval` stage
- **WHEN** an approver requests the repayment preview
- **THEN** the request is refused

#### Scenario: Staff who are not approvers cannot use the preview endpoint
- **GIVEN** a non-approver staff-role session
- **WHEN** they call the repayment-preview endpoint
- **THEN** the request is refused

### Requirement: A borrower can preview the real disclosure for an approved application
A signed-in borrower SHALL be able to retrieve the Truth-in-Lending disclosure (amount financed, fee, net proceeds, monthly payment, total of payments, finance charge, effective rate) for their own application once it is in `Offer` stage, computed from the application's own approved amount, tenor and grade - never re-derived independently of the shared calculation used elsewhere in the system.

#### Scenario: Borrower previews the disclosure for an approved application
- **GIVEN** a signed-in borrower with their own application in `Offer` stage
- **WHEN** they request its disclosure
- **THEN** the response shows the disclosure figures computed from that application's own approved amount, tenor and grade

#### Scenario: Disclosure is refused for an application not yet approved
- **GIVEN** an application not in `Offer` stage
- **WHEN** its borrower requests the disclosure
- **THEN** the request is refused

#### Scenario: A borrower cannot retrieve another borrower's disclosure
- **GIVEN** two borrowers in the same tenant, one with an `Offer`-stage application
- **WHEN** the other borrower requests that application's disclosure
- **THEN** the request is refused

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

### Requirement: An officer can analyze an uploaded bank statement
When an `Info requested` application has "Bank statements, last 3 months" (`ri1`) as a pending requested item, an officer SHALL be able to upload a bank statement against that item and receive a simulated income/obligation analysis and a recommended amount. The analysis SHALL be stored separately from the application's decision record and SHALL NOT alter that record.

#### Scenario: Officer uploads a bank statement and receives the analysis
- **GIVEN** an application in `Info requested` with `ri1` among its requested items
- **WHEN** an officer uploads a valid bank statement file against that item
- **THEN** the response includes the simulated analysis, and the application's own decision record is unchanged

#### Scenario: Upload is refused when no bank statement was requested
- **GIVEN** an application in `Info requested` without `ri1` among its requested items, or an application not in `Info requested` at all
- **WHEN** an officer attempts to upload a bank statement
- **THEN** the request is refused

#### Scenario: Upload is refused for the wrong file type or an oversized file
- **GIVEN** an application awaiting a bank statement
- **WHEN** an officer uploads a file of an unsupported type, or one larger than the configured size limit
- **THEN** the request is refused with a message naming the specific problem

#### Scenario: Staff who are not officers cannot use the endpoint
- **GIVEN** a non-officer staff-role session
- **WHEN** they call the bank-statement-analysis endpoint
- **THEN** the request is refused

### Requirement: A borrower can accept their own Offer-stage application
A signed-in borrower SHALL be able to accept their own `Offer`-stage application, acknowledging the disclosure statement. Acceptance SHALL be refused unless the disclosure is acknowledged. A successful acceptance SHALL generate the application's closing-document checklist (the disclosure statement immediately Acknowledged, the loan agreement and promissory note Sent for signature) and advance the application's stage to `Documentation`, in a single atomic write.

#### Scenario: Borrower accepts their offer
- **GIVEN** a signed-in borrower with their own application in `Offer` stage
- **WHEN** they accept it with the disclosure acknowledged
- **THEN** the closing-document checklist is created and the application moves to `Documentation`

#### Scenario: Acceptance without acknowledging the disclosure is refused
- **GIVEN** a signed-in borrower with their own application in `Offer` stage
- **WHEN** they attempt to accept it without acknowledging the disclosure
- **THEN** the request is refused and the application stays in `Offer`

#### Scenario: Acceptance of an application not in Offer is refused
- **GIVEN** a signed-in borrower with their own application not in `Offer` stage
- **WHEN** they attempt to accept it
- **THEN** the request is refused

#### Scenario: Another borrower's or tenant's application is refused the same way as a missing one
- **GIVEN** an `Offer`-stage application that does not belong to the signed-in borrower, or belongs to a different tenant
- **WHEN** they attempt to accept it
- **THEN** the request is refused the same way as a request for a non-existent application

### Requirement: A borrower can e-sign their closing documents
A signed-in borrower with their own `Documentation`-stage application SHALL be able to sign every currently pending closing document at once, given their full account name (matched case-insensitively, trimmed) and an agreement tick. This is a SIMULATED e-signature with no real signature image or cryptography.

#### Scenario: Signing advances the stage once everything is signed
- **GIVEN** a signed-in borrower with their own `Documentation`-stage application, every closing document pending signature
- **WHEN** they sign successfully
- **THEN** every closing-document item becomes Signed or Acknowledged and the same write advances the application to `Booking`

#### Scenario: Borrower signs their closing documents
- **GIVEN** a signed-in borrower with their own application in `Documentation` stage, with closing documents pending signature
- **WHEN** they sign with their correct name and the agreement ticked
- **THEN** every pending closing document becomes Signed and the application moves to `Booking`

#### Scenario: A name that does not match the account is refused
- **GIVEN** a signed-in borrower with their own application in `Documentation` stage
- **WHEN** they attempt to sign with a name that does not match their account name
- **THEN** the request is refused, naming the account name they must type

#### Scenario: Signing without the agreement tick is refused
- **GIVEN** a signed-in borrower with their own application in `Documentation` stage
- **WHEN** they attempt to sign without ticking the agreement
- **THEN** the request is refused

#### Scenario: Signing is refused when there is nothing pending
- **GIVEN** a signed-in borrower with their own application not in `Documentation` stage, or with no closing document pending signature
- **WHEN** they attempt to sign
- **THEN** the request is refused

#### Scenario: Another borrower's or tenant's application is refused the same way as a missing one
- **GIVEN** a `Documentation`-stage application that does not belong to the signed-in borrower, or belongs to a different tenant
- **WHEN** they attempt to sign it
- **THEN** the request is refused the same way as a request for a non-existent application

### Requirement: Branch officer captures a walk-in application
The API SHALL expose a branch-assisted submission endpoint, restricted to the branch and officer roles, that provisions a real borrower identity for the named customer (or reuses one, by exact tenant-scoped email match, for a returning customer) and then runs the submission through the same validation and decision pipeline as the digital borrower channel's own submission path. The provisioned or reused borrower id SHALL NOT be accepted as request input - only a customer email, name, and age are.

#### Scenario: New-to-bank customer is provisioned and their application decided
- **GIVEN** a branch officer and a customer email with no existing account in the tenant
- **WHEN** a branch-assisted submission is made for that customer with valid loan-request fields and all three consents
- **THEN** a real borrower account and decisioning profile are created for the customer, and the application is persisted with a decision outcome from the real pipeline

#### Scenario: Returning customer's application is filed against their existing account
- **GIVEN** a branch officer and a customer email that already has an account in the tenant
- **WHEN** a branch-assisted submission is made for that email
- **THEN** no duplicate account is created, and the application is filed against the existing account

#### Scenario: Branch-assisted submission enforces the same validation as the digital channel
- **GIVEN** a branch-assisted submission missing a required consent
- **WHEN** it is submitted
- **THEN** the API rejects it with the same error the digital channel would give, and creates no application

#### Scenario: Wrong-role session is refused
- **GIVEN** a signed-in staff session with a role other than branch or officer
- **WHEN** it calls the branch-assisted submission endpoint
- **THEN** the API refuses the request without provisioning any account or creating any application

### Requirement: Branch-assisted provisioning and submission is audit-logged
Every branch-assisted submission attempt SHALL be recorded in the audit log against the acting officer, naming the provisioned or reused borrower's id and the resulting outcome, regardless of whether the submission itself succeeded. The customer's email SHALL NOT appear in the audit entry - the borrower id is sufficient to correlate the entry to the account.

#### Scenario: Audit entry records a successful submission
- **GIVEN** a successful branch-assisted submission
- **WHEN** the tenant's audit log is read
- **THEN** it includes an entry for the acting officer naming the borrower's id and the created application's id, with no customer email or other contact detail in the entry

#### Scenario: Audit entry records a rejected submission
- **GIVEN** a branch-assisted submission rejected for a validation reason (e.g. a missing consent)
- **WHEN** the tenant's audit log is read
- **THEN** it includes an entry for the acting officer naming the borrower's id and that the outcome was not successful, with no customer email or other contact detail in the entry

### Requirement: A compliance user can list every consent record for their tenant
A compliance-role staff user SHALL be able to retrieve every consent record for their tenant, newest-first, each naming its kind, terms version, capture timestamp, channel, and the linked application id and borrower (id and email). The list SHALL be filterable by consent kind and by channel, and searchable by borrower email or application id. Staff who are not compliance SHALL be refused.

#### Scenario: Compliance lists every consent record
- **GIVEN** a signed-in compliance user and consent records across more than one application
- **WHEN** they request the consent-records list
- **THEN** every consent record for their tenant is returned, newest-first, each naming its kind, terms version, capture timestamp, channel, application id, and borrower id and email

#### Scenario: Filtering by consent kind
- **GIVEN** consent records of more than one kind
- **WHEN** compliance requests the list filtered to one kind
- **THEN** only records of that kind are returned

#### Scenario: Filtering by channel
- **GIVEN** consent records captured on more than one channel
- **WHEN** compliance requests the list filtered to one channel
- **THEN** only records captured on that channel are returned

#### Scenario: Searching by borrower email
- **GIVEN** consent records belonging to more than one borrower
- **WHEN** compliance searches by one borrower's email
- **THEN** only that borrower's consent records are returned

#### Scenario: A non-compliance user is refused
- **GIVEN** a signed-in staff session with a role other than compliance
- **WHEN** it requests the consent-records list
- **THEN** the request is refused

#### Scenario: Entries never cross tenants
- **GIVEN** consent records exist for more than one tenant
- **WHEN** a compliance user from one tenant requests the list
- **THEN** only that tenant's own consent records are returned

### Requirement: Anyone can get a real, indicative loan estimate before applying
The API SHALL expose a stateless, unauthenticated endpoint that returns an indicative monthly repayment for a given product, amount, and tenor, computed by the same real monthly-payment calculation used elsewhere in the system, using a fixed, labeled illustrative rate since no risk grade exists before an application is scored. No application or other record SHALL be created by this request.

#### Scenario: A valid estimate request returns a real monthly repayment
- **GIVEN** an amount and tenor within a product's configured limits
- **WHEN** an estimate is requested for that product, amount, and tenor
- **THEN** the response includes a monthly repayment computed by the real calculation, and no application is created

#### Scenario: No authentication is required
- **GIVEN** no signed-in session
- **WHEN** an estimate is requested with valid inputs
- **THEN** the request succeeds

### Requirement: An estimate request outside the product's configured limits is rejected
An amount or tenor outside the product's configured min/max SHALL be rejected, naming the product's actual limits.

#### Scenario: An amount outside the product's limits is rejected
- **GIVEN** an amount outside a product's configured min/max
- **WHEN** an estimate is requested
- **THEN** the request is rejected, naming the product's actual limits

#### Scenario: A tenor outside the product's limits is rejected
- **GIVEN** a tenor outside a product's configured min/max
- **WHEN** an estimate is requested
- **THEN** the request is rejected, naming the product's actual limits

### Requirement: Loan operations can submit a Documentation-complete application for booking
An `ops`-role staff user SHALL be able to submit a `Booking`-stage application for booking, given its approvals are complete, its closing documents are fully signed, the borrower's registration (the point at which real eKYC happens) is within the last 12 months (the pre-booking checklist), and the disbursement account can be verified (see `core-banking`'s simulated pre-booking verification). The submission SHALL carry a client-supplied idempotency key and SHALL advance the application to `Pending checker`.

#### Scenario: Ops submits a ready application for booking
- **GIVEN** a `Booking`-stage application with its closing documents fully signed and the borrower registered within the last 12 months
- **WHEN** an `ops`-role user submits it for booking with an idempotency key
- **THEN** the application moves to `Pending checker`

#### Scenario: Submitting an application not in Booking stage is refused
- **GIVEN** an application not in `Booking` stage
- **WHEN** an `ops`-role user attempts to submit it for booking
- **THEN** the request is refused and the application's stage does not change

#### Scenario: Resubmission with the same idempotency key is a no-op
- **GIVEN** a `Pending checker` application already submitted with idempotency key `K`
- **WHEN** it is submitted again with the same key `K`
- **THEN** the request succeeds without creating a second submission or changing the application's state further

#### Scenario: Wrong-role session is refused
- **GIVEN** a signed-in staff session with a role other than `ops`
- **WHEN** it calls the submit-booking endpoint
- **THEN** the request is refused with an authorization error

#### Scenario: A borrower registered more than 12 months ago is refused
- **GIVEN** a `Booking`-stage application whose borrower registered more than 12 months ago
- **WHEN** an `ops`-role user attempts to submit it for booking
- **THEN** the request is refused, naming the KYC-validity condition, and the application's stage does not change

#### Scenario: A disbursement account that cannot be verified is refused
- **GIVEN** a `Booking`-stage application otherwise ready for booking, while the tenant's simulated core-banking outage mode is on
- **WHEN** an `ops`-role user attempts to submit it for booking
- **THEN** the request is refused, naming that the disbursement account could not be verified, and the application's stage does not change

### Requirement: A different loan operations user must check a submitted booking
An `opssup`-role staff user SHALL be able to check a `Pending checker` application. Checking SHALL be refused if the checking user is the same user who submitted it. On success, the system SHALL create the loan account via the core-banking adapter and advance the application to `Disbursed`. On a simulated core-banking failure, the system SHALL record the failure reason, increment an attempt counter, and revert the application to `Booking`.

#### Scenario: A different user checks and approves the booking
- **GIVEN** a `Pending checker` application submitted by user A
- **WHEN** user B (opssup) checks it and core banking succeeds
- **THEN** a loan account is created and the application moves to `Disbursed`

#### Scenario: The submitting user cannot check their own booking
- **GIVEN** a `Pending checker` application submitted by user A
- **WHEN** user A attempts to check it
- **THEN** the request is refused and the application stays in `Pending checker`

#### Scenario: A simulated core-banking failure reverts the application for retry
- **GIVEN** a `Pending checker` application, and core banking configured to simulate a failure
- **WHEN** an eligible opssup user checks it
- **THEN** the failure reason is recorded, the attempt counter increases by one, no loan account is created, and the application reverts to `Booking`

#### Scenario: The attempt counter persists across a resubmission that fails again
- **GIVEN** an application that already failed once and was resubmitted for booking
- **WHEN** it fails a second check while core banking is still configured to simulate a failure
- **THEN** the attempt counter reads two, not one — it is never reset by resubmission

#### Scenario: Wrong-role session is refused
- **GIVEN** a signed-in staff session with a role other than `opssup`
- **WHEN** it calls the check-booking endpoint
- **THEN** the request is refused with an authorization error

### Requirement: Booking submission and checking is audit-logged
Every submit-booking and check-booking call SHALL be recorded in the audit log against the acting staff user's id, naming the application id and the outcome (submitted, checked-approved, checked-failed), regardless of success. The audit entry SHALL NOT include any borrower contact detail.

#### Scenario: Audit entry records a successful check
- **GIVEN** a successful check-booking call that creates a loan account
- **WHEN** the tenant's audit log is read
- **THEN** it includes an entry for the acting opssup user naming the application id and the created loan account's reference, with no borrower contact detail

#### Scenario: Audit entry records a failed check
- **GIVEN** a check-booking call that hits a simulated core-banking failure
- **WHEN** the tenant's audit log is read
- **THEN** it includes an entry for the acting opssup user naming the application id and the failure reason, with no borrower contact detail

### Requirement: A borrower's incomplete application autosaves and can be resumed
A signed-in borrower SHALL be able to save a partial, not-yet-valid application for a product as a draft, and retrieve it later to resume. Saving a draft SHALL NOT run the decision pipeline and SHALL NOT create a real application. A draft older than 30 days (configurable) SHALL be treated as no longer available. A draft mirrors every `CreateApplicationDto` field (product, amount, tenor, income, obligations, purpose, and the three consent booleans), each optional.

#### Scenario: Borrower saves a partial draft
- **GIVEN** a signed-in borrower who has filled in only some fields of a product's application form
- **WHEN** they save it as a draft
- **THEN** the draft is stored with only the fields provided, and no application is created

#### Scenario: Borrower resumes a saved draft
- **GIVEN** a signed-in borrower with a previously saved draft for a product
- **WHEN** they request that product's draft
- **THEN** the previously saved fields are returned

#### Scenario: A draft past its expiry is no longer available
- **GIVEN** a signed-in borrower with a draft for a product saved more than 30 days ago
- **WHEN** they request that product's draft
- **THEN** no draft is returned

#### Scenario: Saving a draft again overwrites the previous one
- **GIVEN** a signed-in borrower with an existing draft for a product
- **WHEN** they save a new draft for the same product
- **THEN** the previous draft's fields are replaced, not kept alongside it

#### Scenario: A borrower only ever sees their own draft
- **GIVEN** two signed-in borrowers, each with their own draft for the same product
- **WHEN** one of them requests that product's draft
- **THEN** only their own draft is returned

### Requirement: A successful submission clears the matching draft
When a borrower's real submission for a product succeeds, any existing draft of theirs for that same product SHALL be cleared in the same action, so resuming never offers to recreate an application that already exists.

#### Scenario: Submitting clears the matching draft
- **GIVEN** a signed-in borrower with a saved draft for a product
- **WHEN** they successfully submit a real application for that same product
- **THEN** the draft for that product no longer exists

#### Scenario: A rejected submission does not clear the draft
- **GIVEN** a signed-in borrower with a saved draft for a product
- **WHEN** a submission for that product is rejected (e.g. a missing consent)
- **THEN** the draft for that product still exists, unchanged

### Requirement: A borrower can view their own disbursed loan, read live from core
A signed-in borrower SHALL be able to retrieve their own `Disbursed`-stage application's loan account, repayment schedule, and transaction history, read from, or computed on demand by, the core-banking adapter - never cached or re-derived independently.

#### Scenario: Borrower views their disbursed loan
- **GIVEN** a signed-in borrower with their own application in `Disbursed` stage
- **WHEN** they request that application's loan view
- **THEN** the response includes the loan account, its repayment schedule, and its transaction history

#### Scenario: A not-yet-disbursed application is refused
- **GIVEN** a signed-in borrower with their own application not in `Disbursed` stage
- **WHEN** they request that application's loan view
- **THEN** the request is refused

#### Scenario: Another borrower's or tenant's application is refused the same way as a missing one
- **GIVEN** a `Disbursed`-stage application that does not belong to the signed-in borrower, or belongs to a different tenant
- **WHEN** they request that application's loan view
- **THEN** the request is refused the same way a missing application would be

### Requirement: The loan view includes release details computed by the shared disclosure calculation
The loan view SHALL also include release details (net proceeds and effective rate), computed by the same shared disclosure calculation this system already uses for the pre-disbursement disclosure preview, applied to the loan account's own frozen terms - not sourced from the core-banking adapter, which stores no product or fee data.

#### Scenario: Release details accompany the loan account
- **GIVEN** a signed-in borrower with their own application in `Disbursed` stage
- **WHEN** they request that application's loan view
- **THEN** the response also includes net proceeds and effective rate, computed from the loan's own frozen terms

### Requirement: Loan operations can view booking exceptions and reconciliation counts
An `ops`- or `opssup`-role staff user SHALL be able to list `Booking`-stage applications currently carrying a recorded core-banking failure (the exceptions queue), with each entry's product, amount, tenor, idempotency key, failure reason, and attempt count, and SHALL be able to read live-computed reconciliation counts: bookings sent, accounts confirmed, open exceptions, and duplicates detected. Duplicates detected SHALL be computed from the core-banking adapter's own account records (see `core-banking`'s own "A tenant's duplicate-account count is queryable" requirement), never a hardcoded value. Retrying an exception SHALL reuse the application's existing idempotency key.

#### Scenario: Exceptions queue lists a failed booking with its failure state
- **GIVEN** a `Booking`-stage application that reverted after a simulated core-banking failure
- **WHEN** an `ops`-role user requests the exceptions queue
- **THEN** the response includes that application with its product, amount, tenor, failure reason, idempotency key, and attempt count

#### Scenario: A resolved application does not appear in the exceptions queue
- **GIVEN** an application that previously failed booking but has since been successfully checked and disbursed
- **WHEN** an `ops`-role user requests the exceptions queue
- **THEN** that application is not included

#### Scenario: Reconciliation counts reflect real booking and core-banking state
- **GIVEN** a tenant with some applications submitted for booking, some disbursed, and one reverted after a failure
- **WHEN** an `opssup`-role user requests reconciliation counts
- **THEN** bookings sent, accounts confirmed, and open exceptions each reflect the real stored counts, and duplicates detected is computed from `LoanAccountEntity`'s own records rather than a literal constant

#### Scenario: Retrying a failed booking reuses its idempotency key
- **GIVEN** a `Booking`-stage application with a recorded failure and idempotency key `K`
- **WHEN** an `ops`-role user retries it from the exceptions queue
- **THEN** the retry is submitted with the same key `K`

#### Scenario: Wrong-role session is refused
- **GIVEN** a signed-in staff session with a role other than `ops` or `opssup`
- **WHEN** it calls the booking-exceptions or booking-reconciliation endpoint
- **THEN** the request is refused with an authorization error
