# Spec Delta

## ADDED Requirements

### Requirement: Anyone can get a real, indicative loan estimate before applying
The API SHALL expose a stateless, unauthenticated endpoint that returns an indicative monthly repayment for a given product, amount, and tenor, computed by the same real monthly-payment calculation used elsewhere in the system, using a fixed, labeled illustrative rate since no risk grade exists before an application is scored. No application or other record SHALL be created by this request.

#### Scenario: A valid estimate request returns a real monthly repayment
- **GIVEN** an amount and tenor within a product's configured limits
- **WHEN** an estimate is requested for that product, amount, and tenor
- **THEN** the response includes a monthly repayment computed by the real calculation, and no application is created

#### Scenario: No authentication is required
- **GIVEN** no signed-in session
- **WHEN** an estimate is requested with valid inputs
- **THEN** the request succeeds

### Requirement: An estimate request outside the product's configured limits is rejected
An amount or tenor outside the product's configured min/max SHALL be rejected, naming the product's actual limits.

#### Scenario: An amount outside the product's limits is rejected
- **GIVEN** an amount outside a product's configured min/max
- **WHEN** an estimate is requested
- **THEN** the request is rejected, naming the product's actual limits

#### Scenario: A tenor outside the product's limits is rejected
- **GIVEN** a tenor outside a product's configured min/max
- **WHEN** an estimate is requested
- **THEN** the request is rejected, naming the product's actual limits
