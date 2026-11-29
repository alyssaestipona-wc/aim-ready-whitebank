# Spec Delta

## MODIFIED Requirements

### Requirement: A per-application document checklist is seeded from the product and applicant type
Every real application SHALL have a document checklist: a Government ID item always, plus an income-proof item (Payslip for a borrower with a stable income history, Business permit otherwise). Each intake item SHALL report its own status: Missing, Received, or Verified. Once the borrower has accepted their offer, the checklist also includes the application's closing-document items, each reporting Sent for signature, Signed, or Acknowledged.

#### Scenario: Checklist reflects the borrower's own applicant type
- **GIVEN** a real application for a borrower with a stable income history
- **WHEN** staff view its document checklist
- **THEN** the income-proof item is labelled "Payslip", not "Business permit"

#### Scenario: An unuploaded item shows Missing
- **GIVEN** a real application with no documents uploaded yet
- **WHEN** staff view its document checklist
- **THEN** every intake item shows status Missing

#### Scenario: Closing-document items appear only once the offer is accepted
- **GIVEN** a real application not yet in `Documentation` or `Booking` stage
- **WHEN** staff view its document checklist
- **THEN** no closing-document item is shown for it
