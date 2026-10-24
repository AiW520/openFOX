## ADDED Requirements
### Requirement: Query-only original image recovery
The system SHALL recover image results using the original request identity without submitting another generation.

#### Scenario: Local waiting window expired
- **WHEN** a user requests recovery for an image whose local wait has expired
- **THEN** the system queries its original provider and updates the same task only if the attempt is still current
- **AND** no generation POST is issued

#### Scenario: Deleted or replaced attempt
- **WHEN** a task is deleted, regenerated, or its account changes while recovery is pending
- **THEN** the old result does not recreate or overwrite the current task

### Requirement: Direct supplier image delivery
The system SHALL deliver recovered images directly from the supplier to the browser without a website image proxy.

#### Scenario: Shared credential recovery
- **WHEN** a user queries a shared-model image
- **THEN** the gateway verifies ownership and returns only status, request identity and HTTPS image URLs
- **AND** log bodies and Base64 image data are not forwarded

#### Scenario: Supplier image unavailable
- **WHEN** the browser cannot load a recovered image URL
- **THEN** the supplier link remains available for opening directly
- **AND** the system does not fall back to downloading the image on the website server
