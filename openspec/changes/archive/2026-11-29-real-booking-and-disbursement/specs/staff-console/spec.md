# Spec Delta

## ADDED Requirements

### Requirement: Real booking queue screen for loan operations
The console SHALL offer a real (non-simulated) booking queue screen, reading from `apps/api`, reachable only by `ops` and `opssup` roles. It SHALL list real `Booking` and `Pending checker` stage applications, let an `ops` user submit a ready application for booking, and let an `opssup` user check a submitted one.

#### Scenario: Ops submits a booking from the queue screen
- **GIVEN** a signed-in `ops` user viewing a `Booking`-stage application with documents fully signed
- **WHEN** they submit it for booking
- **THEN** the application moves to `Pending checker` and the screen reflects the new stage

#### Scenario: Opssup checks a booking from the queue screen
- **GIVEN** a signed-in `opssup` user viewing a `Pending checker` application submitted by someone else
- **WHEN** they check and approve it
- **THEN** the screen shows the application as `Disbursed`

#### Scenario: A non-ops, non-opssup user does not see the booking queue screen
- **GIVEN** a staff user who is neither `ops` nor `opssup`
- **WHEN** they open the console's navigation
- **THEN** the real booking queue route is not offered, and a direct request for it is refused

#### Scenario: A simulated core-banking failure surfaces the reason on screen
- **GIVEN** an `opssup` user checking a `Pending checker` application while core banking is configured to simulate a failure
- **WHEN** they check it
- **THEN** the screen shows the failure reason and the application reverts to `Booking`
