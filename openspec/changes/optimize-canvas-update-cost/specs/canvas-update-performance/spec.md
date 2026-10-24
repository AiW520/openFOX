## ADDED Requirements
### Requirement: Avoid redundant document persistence
The system SHALL skip unchanged project patches and share persistence for identical immutable document snapshots without weakening the pre-generation durability boundary.

#### Scenario: Repeated flush
- **WHEN** multiple callers flush the same snapshot
- **THEN** they await its single durable write

#### Scenario: Failed write
- **WHEN** persistence fails and a caller flushes again
- **THEN** the write is retried and its failure is propagated if it fails again

#### Scenario: Changed snapshot
- **WHEN** edits arrive while an earlier write is pending
- **THEN** the newer snapshot is persisted after the earlier write and callers await their required snapshot

### Requirement: Bounded viewport publication per frame
The system SHALL coalesce wheel events into one viewport publication per animation frame while retaining accumulated zoom and pointer anchoring.

#### Scenario: Wheel burst
- **WHEN** multiple wheel events arrive before the next frame
- **THEN** a single viewport update reflects all deltas and the final pointer anchor

#### Scenario: Overlay scroll
- **WHEN** the wheel event originates inside an interactive overlay
- **THEN** canvas zoom remains unchanged
