# Spec Delta

## ADDED Requirements

### Requirement: A compliance user can list every consent record for their tenant
A compliance-role staff user SHALL be able to retrieve every consent record for their tenant, newest-first, each naming its kind, terms version, capture timestamp, and the linked application id and borrower (id and email). The list SHALL be filterable by consent kind and searchable by borrower email or application id. Staff who are not compliance SHALL be refused.

#### Scenario: Compliance lists every consent record
- **GIVEN** a signed-in compliance user and consent records across more than one application
- **WHEN** they request the consent-records list
- **THEN** every consent record for their tenant is returned, newest-first, each naming its kind, terms version, capture timestamp, application id, and borrower id and email

#### Scenario: Filtering by consent kind
- **GIVEN** consent records of more than one kind
- **WHEN** compliance requests the list filtered to one kind
- **THEN** only records of that kind are returned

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
