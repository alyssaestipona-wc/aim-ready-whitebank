# core-banking Specification

## Purpose

Simulates WhiteBank's core banking system as the system of record for a booked loan account, so lending can create an account on booking and read its balance, schedule, and transactions live, without ever duplicating that data as a second source of truth.

## Requirements

### Requirement: A loan account can be created for a booked application
The core-banking adapter SHALL create exactly one loan account for an application, given its final approved principal, tenor, and grade. Creation SHALL be idempotent per application: a retried creation for an application that already has an account SHALL return the existing account rather than creating a second one.

#### Scenario: First creation succeeds
- **GIVEN** an application with no existing loan account
- **WHEN** the adapter is asked to create its account
- **THEN** a loan account is created with a loan number, principal, tenor, grade, and a disbursement destination recorded

#### Scenario: Retried creation for the same application is idempotent
- **GIVEN** an application that already has a loan account
- **WHEN** the adapter is asked to create its account again
- **THEN** the existing account is returned and no second account is created

### Requirement: The disbursement destination is a simulated placeholder
Since no real captured bank-account data exists anywhere in the system, the disbursement destination recorded on account creation SHALL be the borrower's own account, represented as a simulated, deterministic value derived from the borrower's id. It SHALL NOT be accepted as caller input, and SHALL NOT be presented as a verified real account number.

#### Scenario: Disbursement destination is derived, not supplied
- **GIVEN** a request to create a loan account that includes a disbursement-destination value
- **WHEN** the account is created
- **THEN** the recorded destination is the simulated value derived from the borrower's id, and any caller-supplied destination value is ignored

### Requirement: Account creation can be configured to simulate a failure
The adapter SHALL support a per-tenant simulated-failure mode. While enabled, an account-creation attempt SHALL fail with a recorded reason instead of creating an account, so the booking workflow's failure-handling path can be exercised without a real core-banking outage.

#### Scenario: Simulated failure mode blocks creation
- **GIVEN** a tenant with the core-banking simulated-failure mode enabled
- **WHEN** an account-creation attempt is made
- **THEN** no account is created and a failure reason is returned

### Requirement: A loan account's balance, schedule, and transactions are always computed live
The adapter SHALL expose the account's current balance, repayment schedule, and transaction history, computed on each read from the account's stored terms using the same calculation used elsewhere in the system. None of these SHALL be persisted as a separately-stored, possibly-stale value.

#### Scenario: Schedule is read live from stored terms
- **GIVEN** a created loan account
- **WHEN** its repayment schedule is read twice, with no intervening change to its terms
- **THEN** both reads return the same schedule, computed from the account's stored terms rather than a cached copy

#### Scenario: Reading an account that does not exist is refused
- **GIVEN** an application with no loan account
- **WHEN** its account is read
- **THEN** the read is refused, naming that no account exists
