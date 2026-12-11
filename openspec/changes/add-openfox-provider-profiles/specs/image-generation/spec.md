## ADDED Requirements

### Requirement: Recover High-Resolution Anchor Previews

The system SHALL try a compressed preview for an image-generation anchor when the supplier image fails to load.

#### Scenario: Original image cannot be decoded

- **WHEN** the original image preview fails to load and its bytes are readable by the browser
- **THEN** the system SHALL display a WebP preview whose longest edge is at most 768 pixels
- **AND** SHALL preserve the original image URL for the generated result and canvas insertion

#### Scenario: Thumbnail generation is unavailable

- **WHEN** cross-origin access or image decoding prevents local thumbnail generation
- **THEN** the system SHALL retain the original image URL as the preview source
