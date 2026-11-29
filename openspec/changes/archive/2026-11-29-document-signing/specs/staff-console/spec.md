# Spec Delta

## MODIFIED Requirements

### Requirement: Real application detail shows a document checklist
The real application detail screen SHALL show the application's document checklist with each item's status, including any closing-document signing status (Sent for signature, Signed, Acknowledged) once the borrower has accepted their offer. An officer SHALL be able to upload a document for a Missing item and verify a Received item from this screen; closing-document signing states are read-only here - signing is a borrower-only action.

#### Scenario: Officer uploads and verifies from the detail screen
- **GIVEN** an officer viewing a real application's detail screen
- **WHEN** they upload a document for a Missing item, then verify it once Received
- **THEN** the checklist shows the item as Verified without leaving the screen

#### Scenario: A non-officer sees the checklist read-only
- **GIVEN** a staff user who is not an officer, viewing a real application's detail screen
- **WHEN** the screen renders
- **THEN** the checklist is shown but no upload or verify action is offered

#### Scenario: Closing-document signing states show read-only
- **GIVEN** staff viewing a real application's detail screen once the borrower has accepted their offer
- **WHEN** the screen renders
- **THEN** the closing-document checklist items show their Sent for signature, Signed, or Acknowledged status, with no staff action offered for them
