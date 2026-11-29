# integration-hub Specification

## Purpose

Defines the shared adapter-mode interface every external-service adapter in this system declares (simulated, sandbox, or live), so the platform can prove every adapter is runnable against a simulated provider before any real provider contract is signed, independent of any one adapter's own domain logic.

## Requirements

### Requirement: Every adapter declares its own mode through one shared type
Every adapter that reaches an external service (bureau/eKYC, bank-statement analysis, core banking) SHALL declare its current mode as one of `simulated`, `sandbox`, or `live`, using one shared type across every adapter - never an ad hoc or adapter-specific representation.

#### Scenario: Every existing adapter declares a valid mode
- **GIVEN** every adapter currently shipped in this system
- **WHEN** each adapter's declared mode is read
- **THEN** each one is exactly one of `simulated`, `sandbox`, or `live`, using the same shared type

### Requirement: Every adapter currently runs in simulated mode
Since no real provider contract has been signed for any external service yet, every adapter's declared mode SHALL currently read `simulated`. This requirement describes the current state and SHALL be updated by whichever future change introduces the first real sandbox or live adapter.

#### Scenario: A conformance check confirms every adapter is simulated today
- **GIVEN** every adapter currently shipped in this system
- **WHEN** a conformance check reads each adapter's declared mode
- **THEN** every one reads `simulated`
