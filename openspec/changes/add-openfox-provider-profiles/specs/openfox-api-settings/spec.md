## ADDED Requirements

### Requirement: Manage Multiple Supplier Profiles

The system SHALL allow users to save multiple supplier profiles with independent API addresses, API keys, model catalogs, default model selections, and media endpoint overrides.

#### Scenario: Add and select a supplier

- **WHEN** a user adds a supplier profile, saves its API address and key, and fetches its models
- **THEN** the model catalog SHALL be scoped to that profile
- **AND** selecting the profile SHALL route default model requests through that profile

#### Scenario: Switch back to a saved supplier

- **WHEN** a user selects a previously configured supplier
- **THEN** its saved default models and endpoint choices SHALL be restored
- **AND** its API credentials SHALL be used for requests routed through that profile

#### Scenario: Do not reuse another supplier's credentials

- **GIVEN** the selected supplier profile has no API key or no longer exists
- **WHEN** a request is resolved for that profile
- **THEN** the system SHALL leave the API key empty
- **AND** SHALL NOT send a key saved for another profile

#### Scenario: Migrate the existing OpenFox configuration

- **WHEN** settings contain the legacy OpenFox API key
- **THEN** the settings page SHALL retain it in the legacy OpenFox profile
- **AND** additional supplier profiles SHALL remain available after settings normalization

#### Scenario: Delete a supplier profile

- **WHEN** a user confirms deletion of a non-legacy supplier profile
- **THEN** the system SHALL remove its model catalog, pricing cache, and references in invocation presets
- **AND** the legacy OpenFox profile SHALL remain available
