# Spec Delta

## ADDED Requirements

### Requirement: Real application detail shows bureau/relationship data and a masked, revealable government ID
The real application detail screen SHALL show the borrower's bureau score, trade lines, utilisation, delinquencies, deposit balance, monthly inflows, and existing-loans count, alongside the government ID masked by default. A "Reveal" action SHALL show the real, unmasked ID for the remainder of that page view.

#### Scenario: Staff views bureau and relationship data
- **GIVEN** a staff user viewing a real application's detail
- **WHEN** the screen renders
- **THEN** it shows the borrower's bureau score, trade lines, utilisation, delinquencies, deposit balance, monthly inflows, and existing-loans count

#### Scenario: The government ID is masked until revealed
- **GIVEN** a staff user viewing a real application's detail
- **WHEN** the screen renders
- **THEN** the government ID shows masked, and selecting "Reveal" shows the real, unmasked value
