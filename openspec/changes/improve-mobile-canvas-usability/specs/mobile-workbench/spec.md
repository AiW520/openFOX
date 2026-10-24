## ADDED Requirements

### Requirement: Discoverable mobile canvas actions
The compact workbench SHALL expose frequent actions using visible Chinese labels and preserve access to canvas switching and view recovery without requiring hover.

#### Scenario: Discover tools on a phone
- **WHEN** a compact user opens either canvas
- **THEN** creation and common navigation actions have visible labels or an explicitly labelled entry
- **AND** canvas-specific tools remain available through a labelled expandable surface

### Requirement: Explicit mobile node editing
The infinite canvas SHALL distinguish ordinary node selection from opening the node editor on compact screens while retaining the existing draft creation and reference selection flows.

#### Scenario: Select and edit an existing node
- **WHEN** a user taps an existing editable node outside reference selection
- **THEN** the node becomes selected and an explicit edit action is available
- **AND** the full editor opens only when that action is invoked

#### Scenario: Create or reference a node
- **WHEN** a user creates a draft that normally opens an editor, or picks a reference
- **THEN** the existing draft editor or reference selection action remains available
- **AND** reference selection does not open an unrelated editor

### Requirement: Reachable mobile editor actions
The mobile editor SHALL keep its inputs and generation action reachable inside the visible viewport with the software keyboard, using shared generation handlers and preserving unsent edits when panels are dismissed.

#### Scenario: Edit with the keyboard open
- **WHEN** the user focuses a prompt on a compact screen
- **THEN** the editor content can scroll and the generation action remains reachable
- **AND** dismissing a tool surface does not clear the draft

### Requirement: Touch-oriented guidance
The compact home and canvases SHALL describe touch interaction rather than desktop keyboard shortcuts and provide a clear way to recover the canvas view.

#### Scenario: Recover after navigation
- **WHEN** a user loses sight of canvas content after pan or zoom
- **THEN** a labelled view recovery action restores a useful view through the existing viewport implementation
