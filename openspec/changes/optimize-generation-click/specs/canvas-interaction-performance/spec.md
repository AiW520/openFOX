## ADDED Requirements
### Requirement: Focused generation preparation work
The canvas SHALL limit generation preparation work to consumers and snapshots needed for the submission while preserving durable recovery targets before paid requests.

#### Scenario: Hidden image editors
- **WHEN** generation updates task state on a many-image canvas
- **THEN** image nodes without an open editor SHALL NOT rebuild unused mention lists
- **AND** text editing and plugin resources SHALL retain valid references

#### Scenario: Selected model validation
- **WHEN** a native generation task checks its route or validates its parameters
- **THEN** the system SHALL resolve only its selected channel, model and capability
- **AND** use current settings and the same adapter parameter contract as the complete catalog
- **AND** reject removed channels or unavailable models without bypassing task persistence or credential checks
