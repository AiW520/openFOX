## ADDED Requirements

### Requirement: Preserve Dual Canvas During Upstream Synchronization
The application SHALL retain both OpenFox canvases and their local data while integrating approved upstream features.

#### Scenario: Upstream removes the embedded workflow
- **WHEN** an upstream release removes the workflow mode
- **THEN** integration SHALL preserve the local infinite canvas and its navigation, persistence and shared model contracts.

### Requirement: Preserve OpenFox Provider Compatibility
The application SHALL enable imported generation capabilities only when their request contracts are supported by the configured OpenFox endpoint.

#### Scenario: Provider-specific upstream capability
- **WHEN** a new upstream model requires an unverified provider-specific endpoint
- **THEN** integration SHALL record the unsupported or unverified capability instead of silently redirecting the request or exposing it as verified support.

### Requirement: Recoverable Feature Integration
The integration SHALL preserve existing completed media and avoid duplicate billable generation when adapting in-place generation and recovery.

#### Scenario: Replacement generation fails
- **WHEN** a replacement request fails or is cancelled
- **THEN** the original media SHALL remain available and recovery SHALL NOT automatically resubmit a billable generation.

### Requirement: Direct Canvas Entry
The application SHALL hide the workbench landing page and retain both canvas choices.

#### Scenario: Root or former home URL
- **WHEN** a user opens the root URL or a former home URL
- **THEN** the selected canvas SHALL open directly with a visible control for switching canvases.
