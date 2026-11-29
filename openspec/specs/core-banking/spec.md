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
The disbursement destination(s) recorded on account creation SHALL be determined entirely by the application's product configuration, never by caller input. A product configured for a single destination of type `borrower_account` SHALL record a simulated, deterministic value derived from the borrower's id, exactly as before. A product configured for a single `third_party` destination SHALL record that destination's configured reference and label. A product configured to split across two destinations SHALL record both, with amounts that always sum exactly to the account's principal.

The adapter SHALL also expose a separate, simulated pre-booking verification operation that confirms it can resolve this same deterministic destination for a given borrower, before any loan account is created. This operation SHALL fail exactly when the tenant's simulated core-banking outage mode (see "Account creation can be configured to simulate a failure") is enabled, returning a reason; otherwise it SHALL succeed and return the same deterministic value account creation would later derive as the destination. This verification remains simulated: it SHALL NOT be presented as confirming a real account, only as confirming the adapter can currently resolve one.

#### Scenario: Disbursement destination is derived, not supplied
- **GIVEN** a request to create a loan account that includes a disbursement-destination value
- **WHEN** the account is created
- **THEN** the recorded destination(s) come from the application's product configuration, and any caller-supplied destination value is ignored

#### Scenario: A product configured for the borrower's own account behaves as before
- **GIVEN** a product configured with a single `borrower_account` destination
- **WHEN** an account is created for an application of that product
- **THEN** the recorded destination is the simulated value derived from the borrower's id, for the account's full principal

#### Scenario: A product configured for a third-party destination pays that destination
- **GIVEN** a product configured with a single `third_party` destination
- **WHEN** an account is created for an application of that product
- **THEN** the recorded destination is that configured third-party reference and label, for the account's full principal

#### Scenario: A product configured to split pays both destinations without rounding drift
- **GIVEN** a product configured to split disbursement between two destinations by percentage
- **WHEN** an account is created with a given principal
- **THEN** two destination records are created, each with its own amount, and the two amounts sum exactly to the principal

#### Scenario: Pre-booking verification succeeds when core banking is reachable
- **GIVEN** a tenant with the simulated core-banking outage mode off
- **WHEN** the disbursement account is verified for a borrower before booking
- **THEN** verification succeeds and returns the same deterministic destination value account creation would later derive for that borrower

#### Scenario: Pre-booking verification fails during a simulated outage
- **GIVEN** a tenant with the simulated core-banking outage mode on
- **WHEN** the disbursement account is verified for a borrower before booking
- **THEN** verification fails with a recorded reason, and no loan account is created as a result of this check

### Requirement: Account creation can be configured to simulate a failure
The adapter SHALL support a per-tenant simulated-failure mode. While enabled, an account-creation attempt SHALL fail with a recorded reason instead of creating an account, so the booking workflow's failure-handling path can be exercised without a real core-banking outage.

#### Scenario: Simulated failure mode blocks creation
- **GIVEN** a tenant with the core-banking simulated-failure mode enabled
- **WHEN** an account-creation attempt is made
- **THEN** no account is created and a failure reason is returned

### Requirement: A loan account's balance, schedule, and transactions are always computed live
The adapter SHALL expose the account's current balance, repayment schedule, and transaction history, computed on each read from the account's stored terms using the same calculation used elsewhere in the system. None of these SHALL be persisted as a separately-stored, possibly-stale value. The transaction history SHALL include one disbursement transaction per recorded destination, each carrying that destination's own type, reference/label, and amount.

#### Scenario: Schedule is read live from stored terms
- **GIVEN** a created loan account
- **WHEN** its repayment schedule is read twice, with no intervening change to its terms
- **THEN** both reads return the same schedule, computed from the account's stored terms rather than a cached copy

#### Scenario: Reading an account that does not exist is refused
- **GIVEN** an application with no loan account
- **WHEN** its account is read
- **THEN** the read is refused, naming that no account exists

#### Scenario: A split disbursement produces one transaction per destination
- **GIVEN** a loan account created from a product configured to split disbursement between two destinations
- **WHEN** its transaction history is read
- **THEN** it includes exactly one disbursement transaction per destination, each showing that destination's own amount

### Requirement: A tenant's duplicate-account count is queryable
The adapter SHALL expose a count of applications that have more than one loan account recorded for them, computed by reading its own stored account records rather than returned as a hardcoded value. Because account creation is idempotent per application (see "A loan account can be created for a booked application"), this count SHALL always be zero in practice; the read still asserts that invariant for a caller (such as a booking reconciliation view) rather than assuming it.

#### Scenario: No duplicates exist
- **GIVEN** a tenant with only idempotently-created loan accounts (at most one per application)
- **WHEN** the duplicate-account count is read
- **THEN** it returns zero, computed from the stored account records
