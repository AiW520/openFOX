## ADDED Requirements

### Requirement: GPT Image 2.6 Model Metadata
The system SHALL recognize `gpt-image-2.6-flare`, `gpt-image-2.6-sunburst`, and `gpt-image-2.6-1k` as distinct image models and reuse their shared metadata in both canvases without claiming provider availability from static catalog membership alone.

#### Scenario: Discovered model receives shared metadata
- **WHEN** the configured provider exposes one of the three model IDs
- **THEN** both canvases SHALL retain that exact ID and use consistent capability metadata
- **AND** existing model selection and provider authorization SHALL remain authoritative.

#### Scenario: Unverified advanced capability
- **WHEN** SVG, markup editing, or complexity support has not been validated for the configured provider
- **THEN** model descriptions SHALL NOT present that capability as verified.
