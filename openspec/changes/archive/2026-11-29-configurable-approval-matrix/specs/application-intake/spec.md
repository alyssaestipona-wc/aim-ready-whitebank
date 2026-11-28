# Spec Delta

## MODIFIED Requirements

### Requirement: Approval is refused above the approver's delegated authority
Approving a recommendation whose amount exceeds the approver's tenant-configured amount limit, or whose decision grade is outside the approver's tenant-configured allowed grades, SHALL be refused with a specific error naming the limit, rather than approved or routed anywhere else. The limit and allowed grades SHALL be tenant configuration, not a hardcoded value.

#### Scenario: Amount above the approver's limit
- **GIVEN** an `Approval`-stage application whose recommended amount is above the approver's tenant-configured limit
- **WHEN** the approver attempts to approve it
- **THEN** the request is refused, naming the limit, and the application stays in `Approval`

#### Scenario: Grade outside the approver's allowed grades
- **GIVEN** an `Approval`-stage application whose decision grade is not one of the approver's tenant-configured allowed grades
- **WHEN** the approver attempts to approve it
- **THEN** the request is refused and the application stays in `Approval`

#### Scenario: Raising the limit immediately allows a previously-refused amount
- **GIVEN** an application whose recommended amount was above the approver's limit
- **WHEN** a tenant administrator raises the limit above that amount
- **THEN** the approver can now approve that same application without any other change
