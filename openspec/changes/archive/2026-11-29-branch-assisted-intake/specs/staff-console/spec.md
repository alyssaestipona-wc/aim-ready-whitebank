# Spec Delta

## ADDED Requirements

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
