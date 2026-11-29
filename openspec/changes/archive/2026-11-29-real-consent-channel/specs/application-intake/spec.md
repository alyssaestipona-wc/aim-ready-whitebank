# Spec Delta

## MODIFIED Requirements

### Requirement: Consent is captured with full provenance
Each of the three consents SHALL be stored as a separate, individually timestamped record carrying the terms version in force at capture time and the channel it was captured on, not one blanket flag.

#### Scenario: Consent records are queryable per application
- **GIVEN** a successfully submitted application
- **WHEN** its consent records are read
- **THEN** each of the three consents has its own timestamp, terms version, and channel stored

#### Scenario: Digital submission records the digital channel
- **GIVEN** a borrower submitting their own application through the digital channel
- **WHEN** the submission succeeds
- **THEN** each of its consent records carries the digital channel

#### Scenario: Branch-assisted submission records the branch channel
- **GIVEN** a branch officer submitting a branch-assisted application
- **WHEN** the submission succeeds
- **THEN** each of its consent records carries the branch channel

### Requirement: A compliance user can list every consent record for their tenant
A compliance-role staff user SHALL be able to retrieve every consent record for their tenant, newest-first, each naming its kind, terms version, capture timestamp, channel, and the linked application id and borrower (id and email). The list SHALL be filterable by consent kind and by channel, and searchable by borrower email or application id. Staff who are not compliance SHALL be refused.

#### Scenario: Compliance lists every consent record
- **GIVEN** a signed-in compliance user and consent records across more than one application
- **WHEN** they request the consent-records list
- **THEN** every consent record for their tenant is returned, newest-first, each naming its kind, terms version, capture timestamp, channel, application id, and borrower id and email

#### Scenario: Filtering by consent kind
- **GIVEN** consent records of more than one kind
- **WHEN** compliance requests the list filtered to one kind
- **THEN** only records of that kind are returned

#### Scenario: Filtering by channel
- **GIVEN** consent records captured on more than one channel
- **WHEN** compliance requests the list filtered to one channel
- **THEN** only records captured on that channel are returned

#### Scenario: Searching by borrower email
- **GIVEN** consent records belonging to more than one borrower
- **WHEN** compliance searches by one borrower's email
- **THEN** only that borrower's consent records are returned

#### Scenario: A non-compliance user is refused
- **GIVEN** a signed-in staff session with a role other than compliance
- **WHEN** it requests the consent-records list
- **THEN** the request is refused

#### Scenario: Entries never cross tenants
- **GIVEN** consent records exist for more than one tenant
- **WHEN** a compliance user from one tenant requests the list
- **THEN** only that tenant's own consent records are returned
