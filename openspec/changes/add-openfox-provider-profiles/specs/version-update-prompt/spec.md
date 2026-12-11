## ADDED Requirements

### Requirement: Replay Update-Ready State

The system SHALL retain the version of a ready Service Worker update until the update is committed or cleared.

#### Scenario: Update is ready before the prompt mounts

- **WHEN** the Service Worker reports a ready update before the lazy update prompt subscribes
- **THEN** the prompt SHALL read the retained version and display the update action

#### Scenario: Pending update is cleared

- **WHEN** the Service Worker reports that no update remains pending
- **THEN** the retained version SHALL be cleared
