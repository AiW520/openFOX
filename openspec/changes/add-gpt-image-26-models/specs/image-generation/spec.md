## ADDED Requirements

### Requirement: GPT Image 2.6 Provider Scoped Requests
The system SHALL preserve the selected GPT Image 2.6 model ID and use generation or edit requests appropriate to the configured provider and input, without silently mapping the request to an older model or resubmitting an uncertain task.

#### Scenario: Generation with reference images
- **WHEN** a user requests an edit with a supported GPT Image 2.6 model and reference images
- **THEN** the system SHALL use the provider-supported edit request contract
- **AND** SHALL NOT infer unverified parameter support from the 2.5 model family.

### Requirement: Preserve Prompt Generated GIF Originals
The system SHALL preserve the original GIF bytes and actual media type when a configured provider returns a GIF for a prompt requesting animation.

#### Scenario: Prompt triggers a GIF response
- **WHEN** a provider returns a valid GIF through the image generation response
- **THEN** storage and original download SHALL retain the GIF format and animation
- **AND** a static thumbnail SHALL NOT replace the original
- **AND** the UI SHALL NOT promise fixed GIF dimensions, frame counts, or frame rates.

#### Scenario: Provider does not support explicit GIF output format
- **WHEN** GIF generation is supported through prompt instructions but the provider rejects `output_format=gif`
- **THEN** the request SHALL use the validated prompt-based contract instead of sending the unsupported format field.
