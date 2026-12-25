## ADDED Requirements

### Requirement: Use OpenAI-compatible Sub2 text and image routes

The system SHALL use the existing OpenAI-compatible bindings for Sub2 text and image models.

#### Scenario: Invoke a Sub2 text or image model

- **GIVEN** a provider profile uses an OpenAI-compatible Sub2 base URL
- **WHEN** the selected model is a text or image model
- **THEN** text requests use `/chat/completions`
- **AND** image generation requests use `/images/generations`
- **AND** image edit requests use `/images/edits` when the selected binding supports editing

### Requirement: Route Sub2 Muse video requests

The system SHALL route the exact `muse-video` model through the Sub2 video generation JSON contract when used with an OpenAI-compatible provider.

#### Scenario: Submit a Muse video task

- **GIVEN** an OpenAI-compatible provider exposes the `muse-video` model
- **WHEN** a video generation request is submitted
- **THEN** the system sends JSON to `/videos/generations` with the model, prompt, integer duration, and aspect ratio
- **AND** the system maps an input image to `image.url` and additional images to `reference_images[].url`
- **AND** the system records the returned `request_id` as the remote task ID
- **AND** the same contract is used by both the main canvas and the workflow canvas

#### Scenario: Complete and retrieve a Muse video task

- **GIVEN** a Muse video task is being polled
- **WHEN** Sub2 returns status `done` with `video.url`
- **THEN** the system reports the task as completed and returns the video URL
- **AND** when no video URL is included, the system retrieves `/videos/{request_id}/content`
- **AND** the system treats `failed` and `expired` as terminal failures
