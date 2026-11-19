## ADDED Requirements

### Requirement: Refresh Models After Application Update
The application SHALL refresh the configured OpenFox model catalog in the background after loading a version without a successful refresh marker for the current credentials.

#### Scenario: Successful refresh
- **WHEN** saved credentials exist and the application version requires refresh
- **THEN** the application SHALL discover models without blocking startup
- **AND** expose newly discovered models while preserving existing selection preferences and default model
- **AND** persist a success marker only after the catalog is saved.

#### Scenario: Unavailable credentials or provider
- **WHEN** credentials are absent or discovery fails
- **THEN** existing models SHALL remain available and no success marker SHALL be written
- **AND** a failed refresh MAY be attempted on the next startup without a timed retry loop.

#### Scenario: Stale request
- **WHEN** credentials change or a newer discovery supersedes an in-flight request
- **THEN** the stale response SHALL NOT replace the newer catalog or mark the update successful.
