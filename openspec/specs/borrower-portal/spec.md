# borrower-portal Specification

## Purpose

The borrower portal is the web app customers use to apply for a personal or
salary loan, follow its progress, respond to requests, accept an offer, sign
documents and view the booked loan. In this phase it runs on simulated data.

## Requirements

### Requirement: Borrower sign-in by email
The portal SHALL sign a borrower in with email and password, checked against the real identity service (`api-auth`) rather than an in-memory mock array. Unknown emails and wrong passwords SHALL get the same error. The page SHALL NOT list demo accounts.

#### Scenario: Wrong password
- **GIVEN** the sign-in page
- **WHEN** `juan.delacruz@email.com` is submitted with a wrong password
- **THEN** a red inline error "Email or password is incorrect." is shown

#### Scenario: Successful sign-in
- **GIVEN** the sign-in page
- **WHEN** valid credentials are submitted
- **THEN** the identity service issues a session, the portal stores it in `wbl_borrower_session`, and the borrower lands on Home, which greets them by first name and shows their deposit account balance

#### Scenario: Signed-out request
- **GIVEN** no borrower session
- **WHEN** any portal page other than sign-in or sign-up is requested
- **THEN** the sign-in page is shown

#### Scenario: Identity service unavailable
- **GIVEN** the sign-in page
- **WHEN** credentials are submitted while the identity service is unreachable
- **THEN** a distinct "We can't sign you in right now. Try again shortly." error is shown, not the generic incorrect-credentials message

### Requirement: Real self-service sign-up
The portal SHALL offer a real (non-simulated) sign-up screen, linked from the real sign-in screen, that creates a real account via the identity service (`api-auth`) and lands the new borrower on a real post-registration screen.

#### Scenario: Successful sign-up
- **GIVEN** the sign-up page
- **WHEN** a valid name, email, password and age are submitted for an email not already registered
- **THEN** a real session is issued and the borrower lands on the real application-status screen

#### Scenario: Duplicate email shows the server's refusal
- **GIVEN** the sign-up page
- **WHEN** an already-registered email is submitted
- **THEN** the server's refusal message is shown inline and no session is issued

#### Scenario: Sign-in links to sign-up
- **GIVEN** the sign-in page
- **WHEN** it renders
- **THEN** a link to the sign-up page is shown

### Requirement: Portal shell
Every portal page SHALL show:
- a slim top strip with the app name and a link to the staff console;
- a header with the bank logo, an inbox icon with a count of items needing action, and a profile icon.

The profile icon SHALL open a menu with the borrower's name and email, Account, and Sign out, and SHALL NOT show the name beside the icon. The header and content SHALL share one centred column. The Guided demo control SHALL NOT appear. A real-but-not-simulated session SHALL still show Sign out.

#### Scenario: Profile menu
- **GIVEN** a signed-in borrower
- **WHEN** the profile icon is selected
- **THEN** a menu opens with the borrower's name and email, Account and Sign out

#### Scenario: Inbox badge
- **GIVEN** the application is waiting on the borrower (info requested, offer, or documents to sign)
- **WHEN** any portal page is shown
- **THEN** the inbox icon shows a badge of 1

#### Scenario: Real-but-not-simulated session shows a sign-out control
- **GIVEN** a borrower who registered through the real sign-up flow (not one of the simulated fixture accounts)
- **WHEN** they view any real portal page
- **THEN** a Sign out control is visible in the header, even though the full profile menu, inbox icon and Account page are not available to them

### Requirement: Home shows status and progress
When the borrower has an open application, Home SHALL show its plain-language status, the next action button where one exists, and a six-step tracker:
1. Submitted
2. Checks
3. Decision
4. Offer accepted
5. Documents signed
6. Funds released

Without an open application, Home SHALL offer "Apply for a loan".

#### Scenario: No application
- **GIVEN** a borrower with no application
- **WHEN** Home is opened
- **THEN** Home shows "Need extra funds?" with an "Apply for a loan" button

#### Scenario: Action needed
- **GIVEN** an application in Info requested
- **WHEN** Home is opened
- **THEN** Home shows "We need a few more documents" and an "Upload documents" button

### Requirement: Three-step loan application
The apply page SHALL collect the following in three steps, then submit to the real `application-intake` endpoint (`apps/api`):
1. product, amount and term, with a live estimated monthly payment;
2. monthly income, other monthly loan payments and purpose;
3. a review and three consents.

Money fields SHALL format with thousands separators and two decimals. Back and Continue SHALL be equal width. Client-side checks are UX only; the API is the validation authority.

#### Scenario: Amount out of range
- **GIVEN** step 1 of the application for a personal loan
- **WHEN** Continue is selected on step 1 with an amount outside the product's limits
- **THEN** a red inline error "Enter an amount between ₱X and ₱Y." is shown and the step does not advance

#### Scenario: Missing consent
- **GIVEN** step 3 of the application
- **WHEN** Submit is selected without all three consents ticked
- **THEN** a red inline error names the missing consents and nothing is submitted

#### Scenario: Duplicate open application
- **GIVEN** an open application for the same product
- **WHEN** a new one is submitted
- **THEN** the API rejects it, naming the existing application, and the portal shows that error with no new application created

#### Scenario: Submission runs checks
- **GIVEN** Juan, signed in with no open application, on step 3 with all consents ticked
- **WHEN** a ₱150,000 / 24-month personal loan is submitted
- **THEN** a "Just a moment…" loading state shows, then "Application sent" shows "You're approved for ₱150,000". The application and its decision record (inputs, rule-set version, model version, outcome) are computed and persisted by `apps/api`, not the browser.

#### Scenario: Decision record is immutable
- **GIVEN** a submitted application with its decision record, persisted by `apps/api`
- **WHEN** later steps change its stage (offer accepted, documents signed, funds released)
- **THEN** the stored decision inputs, versions and outcome are unchanged

#### Scenario: Application service unavailable
- **GIVEN** step 3 of the application with all consents ticked
- **WHEN** submit is selected while the application service is unreachable
- **THEN** a distinct "We couldn't submit your application right now. Try again shortly." error is shown, and nothing is submitted

### Requirement: Simulated bank progression
Because the portal has no shared back office in this phase, its mock layer SHALL stand in for bank staff. About 4 seconds after a stage that waits on the bank, it SHALL advance the application to the next borrower-visible stage:
- a referral becomes an information request;
- after the borrower uploads, the case becomes an offer;
- an accepted offer gets documents to sign;
- signed documents are booked and the funds are released.

Each simulated step SHALL be recorded in the history as simulated.

#### Scenario: Accepted offer gets documents
- **GIVEN** the borrower accepted an offer
- **WHEN** about 4 seconds pass
- **THEN** the status becomes "Sign your loan documents" with a "Sign documents" action

#### Scenario: Referral asks for documents
- **GIVEN** an application referred for review
- **WHEN** about 4 seconds pass
- **THEN** the status becomes "We need a few more documents"

### Requirement: Inbox
The inbox SHALL list action items first, then application updates, then general bank messages. It SHALL be paginated at 8 per page. Selecting an action item SHALL open its screen.

#### Scenario: Paging the inbox
- **GIVEN** more than 8 messages
- **WHEN** page 2 is selected
- **THEN** the next 8 messages are shown

### Requirement: Upload requested documents
The upload page SHALL accept a file only while information is requested. It SHALL reject an unsupported type, or a file over the tenant's document size limit (seeded as 10 MB), with a red inline error. A valid upload SHALL return the application to review.

#### Scenario: File too large
- **GIVEN** an open information request
- **WHEN** a 41 MB file is submitted
- **THEN** "This file is 41 MB. The limit is 10 MB." is shown in red and nothing is uploaded

#### Scenario: Nothing requested
- **GIVEN** no information request
- **WHEN** the upload page is opened
- **THEN** the upload page shows "Nothing to upload"

#### Scenario: Valid upload
- **GIVEN** an open information request
- **WHEN** a PDF bank statement is chosen and submitted
- **THEN** Home shows the application back in review with a toast "Documents received. Virus scan passed."

### Requirement: Offer and disclosure
The offer page SHALL show the amount, the monthly payment and a disclosure statement:
- amount financed;
- processing fee;
- net proceeds (labelled “You receive”);
- monthly payment;
- total of payments;
- finance charge;
- effective interest rate.

A counter-offer SHALL be marked as one. Accept SHALL stay disabled until the borrower acknowledges the disclosure.

#### Scenario: Counter-offer marked
- **GIVEN** an offer for less than the amount applied for
- **WHEN** the offer page is opened
- **THEN** a "Counter-offer" note states the amount asked for

#### Scenario: Accept offer
- **GIVEN** the offer page
- **WHEN** the disclosure is acknowledged and Accept offer is selected
- **THEN** the borrower returns to Home with a toast "Offer accepted. We’ll send your documents to sign."

### Requirement: Electronic signing
The sign page SHALL list each document with a Read action that opens it in the document viewer. Signing SHALL require the borrower's full name as it appears on the account (ignoring letter case and surrounding spaces) and an agreement tick.

#### Scenario: Name mismatch
- **GIVEN** documents ready to sign
- **WHEN** a different name is typed and Sign documents is selected
- **THEN** a red inline error asks for the name exactly as on the account

### Requirement: Loan view reads from core
After release, the loan page SHALL show:
- the loan number and outstanding balance;
- the release details and the effective rate;
- the full repayment schedule, paginated 12 per page.

The page SHALL label these figures as read from core banking. In this phase they are a simulated core response.

#### Scenario: No loan yet
- **GIVEN** no released loan
- **WHEN** the loan page is opened
- **THEN** the loan page shows "No active loan"

### Requirement: Account page
The account page SHALL show the borrower's name, email, customer number, employer, customer-since year and deposit account, plus a Sign out button.

#### Scenario: Sign out
- **GIVEN** a signed-in borrower
- **WHEN** Sign out is selected on Account or in the profile menu
- **THEN** the session ends and the sign-in page is shown

### Requirement: Simulated portal state
The portal SHALL keep the borrower's simulated applications in the browser so they survive reloads. Every simulated record SHALL carry a tenant identifier.

#### Scenario: Reload keeps progress
- **GIVEN** an application in Offer
- **WHEN** the page is reloaded
- **THEN** the same application and stage are shown

### Requirement: Real application status screen
The portal SHALL offer a real (non-simulated) application-status screen, reading from `apps/api`, distinct from the existing simulated Home/Loan/Inbox/Offer screens, which continue to show simulated applications unaffected by this requirement. It SHALL show each real application's product, amount, tenor, and a plain-language status (never a raw internal stage string), with a stated next action where one applies.

#### Scenario: Borrower opens the real status screen
- **GIVEN** a signed-in borrower with a real application
- **WHEN** they open the real status screen
- **THEN** they see that application's product, amount, tenor, and plain-language status

#### Scenario: A declined or withdrawn application still shows its final status
- **GIVEN** a real application that has been declined or withdrawn
- **WHEN** the screen renders
- **THEN** its final status and reason (if declined) are shown, not removed from view

#### Scenario: No manual refresh required
- **GIVEN** the real status screen is open
- **WHEN** the underlying application's stage changes
- **THEN** the screen reflects the new stage without the borrower reloading the page, refetching automatically on a reasonable interval and whenever the page regains focus

### Requirement: Plain-language stage names cover every real stage
Every real `ApplicationStage` value (`Review`, `Info requested`, `Approval`, `Offer`, `Documentation`, `Booking`, `Declined`, `Disbursed`, `Withdrawn`) SHALL have its own plain-language heading and description, never showing the raw stage string to the borrower.

#### Scenario: An Approval-stage application still reads as "in review"
- **GIVEN** a real application in the `Approval` stage
- **WHEN** the status screen renders
- **THEN** the borrower sees a plain-language "in review" style message, never the word "Approval" as an internal stage label

#### Scenario: A Documentation-stage application reads as needing a signature
- **GIVEN** a real application in the `Documentation` stage
- **WHEN** the status screen renders
- **THEN** the borrower sees a plain-language message naming the closing documents to sign, never the word "Documentation" as an internal stage label

#### Scenario: A Booking-stage application reads as in progress
- **GIVEN** a real application in the `Booking` stage
- **WHEN** the status screen renders
- **THEN** the borrower sees a plain-language "setting up your loan" style message, never the word "Booking" as an internal stage label

### Requirement: Real disclosure preview on the real status screen
The real application status screen SHALL offer a real disclosure preview for an `Offer`-stage application, showing amount financed, fee, net proceeds, monthly payment, total of payments, finance charge and effective rate, reading from `apps/api` - distinct from the existing simulated Offer screen, which continues to show simulated terms unaffected by this requirement.

#### Scenario: Borrower views the real loan terms for an approved application
- **GIVEN** a signed-in borrower with a real application in `Offer` stage
- **WHEN** they open its loan terms on the real status screen
- **THEN** they see the real disclosure figures for that application

#### Scenario: The action is not offered for an application that isn't yet approved
- **GIVEN** a real application not in `Offer` stage
- **WHEN** the status screen renders that application
- **THEN** no loan-terms action is shown for it

### Requirement: Real accept-offer action on the real status screen
The real application-status screen SHALL offer a real accept-offer action for an `Offer`-stage application: an acknowledgement checkbox for the disclosure statement, and an Accept offer button disabled until it is ticked. A successful acceptance SHALL refresh the screen to its new `Documentation` status.

#### Scenario: Borrower accepts a real offer
- **GIVEN** a signed-in borrower with a real application in `Offer` stage
- **WHEN** they acknowledge the disclosure and select Accept offer
- **THEN** the application's status updates to reflect `Documentation`, without a page reload

#### Scenario: Accept offer stays disabled until acknowledged
- **GIVEN** a signed-in borrower with a real application in `Offer` stage
- **WHEN** the disclosure acknowledgement is not ticked
- **THEN** the Accept offer button is disabled

### Requirement: Real document-signing action on the real status screen
The real application-status screen SHALL offer a real document-signing action for a `Documentation`-stage application: a field for the borrower's typed full name and an agreement tick, matching the SIMULATED sign page's own validation messages. A successful signing SHALL apply a real cryptographic digital signature to the loan agreement and promissory note, using a self-signed, demo-grade certificate explicitly disclosed as such, and SHALL refresh the screen to its new `Booking` status with the signed documents downloadable.

#### Scenario: Borrower signs their real closing documents
- **GIVEN** a signed-in borrower with a real application in `Documentation` stage
- **WHEN** they type their full name, tick the agreement, and select Sign documents
- **THEN** the application's status updates to reflect `Booking`, without a page reload, and the loan agreement and promissory note are real, digitally signed, downloadable files

#### Scenario: A name mismatch shows the server's refusal
- **GIVEN** a signed-in borrower with a real application in `Documentation` stage
- **WHEN** they type a name that does not match their account and select Sign documents
- **THEN** the server's refusal, naming the account name they must type, is shown inline

### Requirement: Real loan view on the real application-status screen
The real application-status screen SHALL offer a real loan view for a `Disbursed`-stage application: the loan number and outstanding balance, release details and effective rate, and the full repayment schedule paginated 12 per page - reading from `apps/api`, distinct from the existing simulated Loan page, which continues to show simulated data unaffected by this requirement. The screen SHALL label the loan number, balance, and repayment schedule as read from core banking.

#### Scenario: Borrower views their real loan
- **GIVEN** a signed-in borrower with their own application in `Disbursed` stage
- **WHEN** they open the real application-status screen
- **THEN** it shows the loan number, outstanding balance, release details, effective rate, and paginated repayment schedule, read from `apps/api`

#### Scenario: A non-disbursed application shows no loan view
- **GIVEN** a signed-in borrower with their own application not in `Disbursed` stage
- **WHEN** they open the real application-status screen
- **THEN** no loan view is shown for that application

### Requirement: Release details on the real loan view are not labeled as core-banking data
Release details and effective rate, shown alongside the real loan view, are computed by the same shared disclosure calculation used elsewhere in this system, not core-banking data, and SHALL NOT be labeled as read from core banking.

#### Scenario: Release details are shown without a core-banking label
- **GIVEN** a signed-in borrower viewing their real loan view
- **WHEN** release details and effective rate are shown
- **THEN** they are not labeled as read from core banking
