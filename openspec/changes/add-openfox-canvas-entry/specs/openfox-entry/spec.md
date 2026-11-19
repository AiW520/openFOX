## ADDED Requirements
### Requirement: Manual token configuration
The canvas SHALL retain drafts and open settings when generation lacks a token, and SHALL NOT resume generation automatically after saving.

#### Scenario: Missing token
- **WHEN** the user generates without credentials
- **THEN** settings open with a token-management link and no generation request is sent

#### Scenario: Invalid token or insufficient balance
- **WHEN** the API rejects credentials or reports insufficient balance
- **THEN** credential failures offer configuration while balance failures offer wallet access

### Requirement: API console canvas entry
The API console SHALL provide a desktop canvas embed and a mobile standalone entry without transmitting tokens in URLs or messages.

#### Scenario: Desktop
- **WHEN** an authenticated user opens the canvas entry on desktop
- **THEN** the canvas loads with a permanent standalone link

#### Scenario: Mobile
- **WHEN** the entry is opened on mobile
- **THEN** a standalone launch button is displayed without mounting an iframe
