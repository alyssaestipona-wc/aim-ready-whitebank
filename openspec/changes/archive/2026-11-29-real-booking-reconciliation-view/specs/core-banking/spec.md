# Spec Delta

## ADDED Requirements

### Requirement: A tenant's duplicate-account count is queryable
The adapter SHALL expose a count of applications that have more than one loan account recorded for them, computed by reading its own stored account records rather than returned as a hardcoded value. Because account creation is idempotent per application (see "A loan account can be created for a booked application"), this count SHALL always be zero in practice; the read still asserts that invariant for a caller (such as a booking reconciliation view) rather than assuming it.

#### Scenario: No duplicates exist
- **GIVEN** a tenant with only idempotently-created loan accounts (at most one per application)
- **WHEN** the duplicate-account count is read
- **THEN** it returns zero, computed from the stored account records
