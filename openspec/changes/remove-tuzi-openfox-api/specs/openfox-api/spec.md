## ADDED Requirements
### Requirement: Public OpenFox API configuration
The public workbench SHALL use `https://api.openfox.vip/v1` as its canonical API base URL, SHALL allow the user to edit an API key stored in the browser's local configuration, and SHALL not require a platform access code or shared session.

#### Scenario: First visit
- **WHEN** a user opens the public workbench without a configured API key
- **THEN** the workbench loads without a platform gate and prompts for an OpenFox API key when an AI operation is requested.

### Requirement: Browser-direct provider requests
Model discovery, generation, and supported image recovery SHALL call the OpenFox endpoint directly from the browser and SHALL not construct Tuzi proxy or publisher-gateway URLs.

#### Scenario: Recover a missing image
- **WHEN** a compatible backend recovery contract has been verified and enabled
- **THEN** the browser queries OpenFox directly and displays the recovered image without routing image bytes through the public server.

#### Scenario: Recovery is not supported
- **WHEN** a generation response is interrupted and the backend recovery contract is unverified
- **THEN** the workbench preserves the uncertain task, explains that result lookup is unavailable, and does not automatically resubmit or call a legacy endpoint.

### Requirement: Public branding cleanup
The public workbench SHALL not display Tuzi, OpenTu platform-gate, QR-code, or legacy analytics branding.

#### Scenario: Error screen
- **WHEN** an uncaught error is shown
- **THEN** the error screen provides recovery and diagnostics actions without QR-code or legacy service contact content.

## REMOVED Requirements
### Requirement: Public Tuzi platform gate
**Reason**: OpenFox now authenticates against its own API endpoint with user-provided keys.
**Migration**: Existing local Tuzi profiles are ignored or migrated to the OpenFox default channel; users enter an OpenFox key.
