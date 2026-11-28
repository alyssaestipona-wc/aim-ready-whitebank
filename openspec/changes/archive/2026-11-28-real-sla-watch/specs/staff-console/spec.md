# Spec Delta

## ADDED Requirements

### Requirement: Real SLA-watch screen lists every open case soonest-due first
The console SHALL offer a real (non-simulated) SLA-watch screen, reading from `apps/api`, distinct from the existing simulated `/sla` screen. It SHALL list every open real application (not `Declined`, `Disbursed`, or `Withdrawn`), ordered soonest-due first.

#### Scenario: Staff user opens the real SLA-watch screen
- **GIVEN** a signed-in staff user with real open applications across several stages in their tenant
- **WHEN** they open the real SLA-watch screen
- **THEN** the list shows those applications ordered by least time remaining first, and never includes a `Declined`, `Disbursed`, or `Withdrawn` application

### Requirement: Real SLA-watch screen shows breach and at-risk KPI tiles
The real SLA-watch screen SHALL show KPI tiles for the count of breached cases, the count due within 2 hours, and the count on track, computed from real data, never hardcoded.

#### Scenario: KPI tiles reflect real data
- **GIVEN** a mix of breached, at-risk, and on-track real open applications
- **WHEN** the screen renders
- **THEN** each KPI tile shows the real, current count for their tenant
