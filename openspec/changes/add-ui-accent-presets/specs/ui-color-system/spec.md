## ADDED Requirements

### Requirement: Optional interface accent presets
The application SHALL keep its existing appearance by default and allow an explicit local accent override for both editor surfaces and interface controls.

#### Scenario: Choose a preset
- **WHEN** a user selects a preset in settings
- **THEN** canvas backgrounds, visible grids, node surfaces, toolbars, primary actions, selected states and focus indicators in supported views use the chosen accent without reloading
- **AND** document content, exported colors and status colors remain unchanged

#### Scenario: Restore local preference
- **WHEN** the app reloads with a saved valid preference
- **THEN** it restores the accent independently of the current brightness mode

#### Scenario: Invalid preference or blocked storage
- **WHEN** local storage is unreadable or the saved value is invalid
- **THEN** the app starts with the original interface appearance
