# Spec Delta

## MODIFIED Requirements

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

## ADDED Requirements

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
