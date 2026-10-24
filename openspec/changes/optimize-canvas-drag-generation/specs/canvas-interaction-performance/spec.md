## ADDED Requirements
### Requirement: Isolate geometry updates
The system SHALL avoid rebuilding unchanged node reference data and rendering unchanged node content solely because another node moves.

#### Scenario: Drag one image node
- **WHEN** an image node moves without any resource or connection change
- **THEN** unrelated node reference data is reused
- **AND** selection, connection anchors, grouping and undo remain correct

### Requirement: Responsive generation preparation
The system SHALL display generation preparation state and avoid duplicate reference conversion while preserving durable one-shot submission.

#### Scenario: Prepare multiple reference images
- **WHEN** the user starts image generation
- **THEN** preparation feedback appears before expensive processing
- **AND** duplicate reference material within that submission is reused
- **AND** no generation request is sent before task persistence succeeds

#### Scenario: Preparation fails or is cancelled
- **WHEN** preparation fails or the user cancels it
- **THEN** the preparation state is cleared and no new generation request is issued
