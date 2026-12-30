## ADDED Requirements

### Requirement: Responsive concurrent image submissions
The canvas SHALL preserve independent image attempts, with bounded execution and no implicit resubmission after an ambiguous failure.

#### Scenario: Two independent runs
- **WHEN** the user submits a revised prompt while a previous new-node run is in progress
- **THEN** the new run keeps its own settings and result slots
- **AND** the first run keeps its own attempts and can finish independently

#### Scenario: Burst and cancellation
- **WHEN** more image requests arrive than can run
- **THEN** the excess requests wait and a cancelled waiting item sends no request
- **AND** a failed attempt releases its execution capacity

### Requirement: Progressive results
Each completed image SHALL become usable without waiting for slower siblings.

#### Scenario: Partial results
- **WHEN** one image can be saved while a sibling download is pending
- **THEN** the saved image can be viewed immediately and failed siblings retain their original positions for recovery

#### Scenario: Zoom and recovery
- **WHEN** the user pans or zooms
- **THEN** the canvas can reuse smaller previews without replacing original image files
