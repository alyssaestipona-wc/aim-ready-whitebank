# Spec Delta

## MODIFIED Requirements

### Requirement: Two-step verification for staff and admin accounts
The API SHALL require a second, six-digit verification-code step for staff and tenant-administrator accounts before issuing a session. The code SHALL be bound to the specific login attempt and SHALL be rejected if it does not match or if no password step preceded it. The code SHALL be generated and held server-side only, never embedded in or recoverable from any token or value given to the client, so that holding the pending-login token alone never reveals the code. An account SHALL be locked out of further attempts on a given pending login after 5 consecutive incorrect codes, even if a subsequently-submitted code would otherwise have matched.

#### Scenario: Correct code issues a session
- **GIVEN** a staff account that completed the password step
- **WHEN** the matching six-digit code is submitted
- **THEN** the API issues a signed session for that account

#### Scenario: Incorrect code
- **GIVEN** a staff account that completed the password step
- **WHEN** a code that does not match is submitted
- **THEN** the API responds with an error and does not issue a session

#### Scenario: Code without a prior password step
- **GIVEN** no completed password step for an account
- **WHEN** a verification code is submitted on its own
- **THEN** the API rejects the request and does not issue a session

#### Scenario: The code is never recoverable from the pending-login token
- **GIVEN** a staff account that completed the password step
- **WHEN** the resulting pending-login token's own payload is decoded, with no access to the server's signing secret
- **THEN** the decoded payload does not contain the verification code in any form

#### Scenario: Too many incorrect attempts locks out the pending login
- **GIVEN** a staff account that completed the password step
- **WHEN** 5 consecutive incorrect codes have been submitted for that pending login
- **THEN** the API rejects every further code submitted against it, including the originally-correct code
