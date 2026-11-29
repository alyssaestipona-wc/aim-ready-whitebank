# Spec Delta

## MODIFIED Requirements

### Requirement: The disbursement destination is a simulated placeholder
Since no real captured bank-account data exists anywhere in the system, the disbursement destination recorded on account creation SHALL be the borrower's own account, represented as a simulated, deterministic value derived from the borrower's id. It SHALL NOT be accepted as caller input, and SHALL NOT be presented as a verified real account number.

The adapter SHALL also expose a separate, simulated pre-booking verification operation that confirms it can resolve this same deterministic destination for a given borrower, before any loan account is created. This operation SHALL fail exactly when the tenant's simulated core-banking outage mode (see "Account creation can be configured to simulate a failure") is enabled, returning a reason; otherwise it SHALL succeed and return the same deterministic value account creation would later derive as the destination. This verification remains simulated: it SHALL NOT be presented as confirming a real account, only as confirming the adapter can currently resolve one.

#### Scenario: Disbursement destination is derived, not supplied
- **GIVEN** a request to create a loan account that includes a disbursement-destination value
- **WHEN** the account is created
- **THEN** the recorded destination is the simulated value derived from the borrower's id, and any caller-supplied destination value is ignored

#### Scenario: Pre-booking verification succeeds when core banking is reachable
- **GIVEN** a tenant with the simulated core-banking outage mode off
- **WHEN** the disbursement account is verified for a borrower before booking
- **THEN** verification succeeds and returns the same deterministic destination value account creation would later derive for that borrower

#### Scenario: Pre-booking verification fails during a simulated outage
- **GIVEN** a tenant with the simulated core-banking outage mode on
- **WHEN** the disbursement account is verified for a borrower before booking
- **THEN** verification fails with a recorded reason, and no loan account is created as a result of this check
