# Spec Delta

## MODIFIED Requirements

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
