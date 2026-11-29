# Spec Delta

## ADDED Requirements

### Requirement: A borrower's incomplete application autosaves and can be resumed
A signed-in borrower SHALL be able to save a partial, not-yet-valid application for a product as a draft, and retrieve it later to resume. Saving a draft SHALL NOT run the decision pipeline and SHALL NOT create a real application. A draft older than 30 days (configurable) SHALL be treated as no longer available. A draft mirrors every `CreateApplicationDto` field (product, amount, tenor, income, obligations, purpose, and the three consent booleans), each optional.

#### Scenario: Borrower saves a partial draft
- **GIVEN** a signed-in borrower who has filled in only some fields of a product's application form
- **WHEN** they save it as a draft
- **THEN** the draft is stored with only the fields provided, and no application is created

#### Scenario: Borrower resumes a saved draft
- **GIVEN** a signed-in borrower with a previously saved draft for a product
- **WHEN** they request that product's draft
- **THEN** the previously saved fields are returned

#### Scenario: A draft past its expiry is no longer available
- **GIVEN** a signed-in borrower with a draft for a product saved more than 30 days ago
- **WHEN** they request that product's draft
- **THEN** no draft is returned

#### Scenario: Saving a draft again overwrites the previous one
- **GIVEN** a signed-in borrower with an existing draft for a product
- **WHEN** they save a new draft for the same product
- **THEN** the previous draft's fields are replaced, not kept alongside it

#### Scenario: A borrower only ever sees their own draft
- **GIVEN** two signed-in borrowers, each with their own draft for the same product
- **WHEN** one of them requests that product's draft
- **THEN** only their own draft is returned

### Requirement: A successful submission clears the matching draft
When a borrower's real submission for a product succeeds, any existing draft of theirs for that same product SHALL be cleared in the same action, so resuming never offers to recreate an application that already exists.

#### Scenario: Submitting clears the matching draft
- **GIVEN** a signed-in borrower with a saved draft for a product
- **WHEN** they successfully submit a real application for that same product
- **THEN** the draft for that product no longer exists

#### Scenario: A rejected submission does not clear the draft
- **GIVEN** a signed-in borrower with a saved draft for a product
- **WHEN** a submission for that product is rejected (e.g. a missing consent)
- **THEN** the draft for that product still exists, unchanged
