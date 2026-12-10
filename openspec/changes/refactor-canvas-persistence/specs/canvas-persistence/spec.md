## ADDED Requirements
### Requirement: Atomic incremental canvas persistence
The system SHALL persist changed projects independently and commit their manifest and task metadata atomically before generation requests. Failed saves SHALL reject generation preparation and remain retryable. Stale tabs SHALL not overwrite newer commits.

#### Scenario: Multi-image generation
- **WHEN** several image slots are submitted together
- **THEN** all attempt identities are saved in one commit before requests are issued
- **AND** unchanged project bodies are not rewritten

### Requirement: Safe legacy migration
The system SHALL retain the legacy snapshot while migrating, reject unknown or corrupt storage, and never replace unreadable data with an empty canvas list.

#### Scenario: Migration fails
- **WHEN** migration is aborted or storage is unavailable
- **THEN** the legacy snapshot remains intact and the user sees an error

#### Scenario: Reload after migration
- **WHEN** the page reloads after a successful migration
- **THEN** the versioned manifest and individual projects are authoritative
