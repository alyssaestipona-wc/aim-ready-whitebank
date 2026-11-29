# Spec Delta

## ADDED Requirements

### Requirement: Real decisioning-status visibility on the Decisioning dashboard
The Decisioning dashboard SHALL show the tenant's real, current kill-switch and bureau-down state - not a simulated or static value - via a real, read-only API call. Officer, approver, risk and compliance staff SHALL be able to read this state; the tenant administrator SHALL NOT (that surface stays reachable only through `GET /tenant-config`, which requires the delegated-authority fields this endpoint omits).

#### Scenario: Kill switch on is shown for real
- **GIVEN** the tenant administrator has turned the real kill switch on from the admin console
- **WHEN** a risk, officer, approver or compliance staff member opens the Decisioning dashboard
- **THEN** the dashboard shows a kill-switch-on warning and marks every product's status as kill-switch-on, sourced from the real tenant-config state

#### Scenario: Bureau outage is shown for real and distinctly from the kill switch
- **GIVEN** the real bureau-down flag is on and the kill switch is off
- **WHEN** a risk, officer, approver or compliance staff member opens the Decisioning dashboard
- **THEN** the dashboard shows a bureau-unavailable warning, distinct from the kill-switch warning, sourced from the real tenant-config state

#### Scenario: Clear state shows no warning
- **GIVEN** both the real kill switch and the real bureau-down flag are off
- **WHEN** a risk, officer, approver or compliance staff member opens the Decisioning dashboard
- **THEN** no kill-switch or bureau-outage warning is shown, and each product's status reflects its real automation mode

#### Scenario: The endpoint is scoped narrower than the full tenant-config surface
- **GIVEN** a tenant administrator session
- **WHEN** the administrator calls the decisioning-status endpoint directly
- **THEN** the request is refused, since this endpoint is for the staff roles listed above, not the admin-only full tenant-config surface
