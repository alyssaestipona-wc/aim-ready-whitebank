# Spec Delta

## MODIFIED Requirements

### Requirement: The disbursement destination is a simulated placeholder
The disbursement destination(s) recorded on account creation SHALL be
determined entirely by the application's product configuration, never by
caller input. A product configured for a single destination of type
`borrower_account` SHALL record a simulated, deterministic value derived
from the borrower's id, exactly as before. A product configured for a
single `third_party` destination SHALL record that destination's
configured reference and label. A product configured to split across two
destinations SHALL record both, with amounts that always sum exactly to
the account's principal.

#### Scenario: Disbursement destination is derived, not supplied
- **GIVEN** a request to create a loan account that includes a
  disbursement-destination value
- **WHEN** the account is created
- **THEN** the recorded destination(s) come from the application's
  product configuration, and any caller-supplied destination value is
  ignored

#### Scenario: A product configured for the borrower's own account behaves as before
- **GIVEN** a product configured with a single `borrower_account`
  destination
- **WHEN** an account is created for an application of that product
- **THEN** the recorded destination is the simulated value derived from
  the borrower's id, for the account's full principal

#### Scenario: A product configured for a third-party destination pays that destination
- **GIVEN** a product configured with a single `third_party` destination
- **WHEN** an account is created for an application of that product
- **THEN** the recorded destination is that configured third-party
  reference and label, for the account's full principal

#### Scenario: A product configured to split pays both destinations without rounding drift
- **GIVEN** a product configured to split disbursement between two
  destinations by percentage
- **WHEN** an account is created with a given principal
- **THEN** two destination records are created, each with its own amount,
  and the two amounts sum exactly to the principal

### Requirement: A loan account's balance, schedule, and transactions are always computed live
The adapter SHALL expose the account's current balance, repayment
schedule, and transaction history, computed on each read from the
account's stored terms using the same calculation used elsewhere in the
system. None of these SHALL be persisted as a separately-stored, possibly-
stale value. The transaction history SHALL include one disbursement
transaction per recorded destination, each carrying that destination's
own type, reference/label, and amount.

#### Scenario: Schedule is read live from stored terms
- **GIVEN** a created loan account
- **WHEN** its repayment schedule is read twice, with no intervening
  change to its terms
- **THEN** both reads return the same schedule, computed from the
  account's stored terms rather than a cached copy

#### Scenario: Reading an account that does not exist is refused
- **GIVEN** an application with no loan account
- **WHEN** its account is read
- **THEN** the read is refused, naming that no account exists

#### Scenario: A split disbursement produces one transaction per destination
- **GIVEN** a loan account created from a product configured to split
  disbursement between two destinations
- **WHEN** its transaction history is read
- **THEN** it includes exactly one disbursement transaction per
  destination, each showing that destination's own amount
