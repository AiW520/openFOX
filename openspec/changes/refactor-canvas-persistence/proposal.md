# Change: Persist infinite canvases independently

## Why
Desktop generation still blocks. Current forced saves JSON-serialize every project; multi-image submission repeats these saves. The user selected B (storage refactor) on 2026-10-28 after comparison with focused optimization A.

## What Changes
- Store individual projects as structured IndexedDB records, with an atomic versioned manifest in the existing infinite-canvas/app_state store.
- Migrate the legacy snapshot transactionally, preserving it as a backup; fail closed on corrupt or unknown records.
- Write changed projects only, and reject stale-tab writes using manifest revisions.
- Prepare all slots of a multi-image submission before one durable save, preserving task ownership and pre-request persistence.
- Surface storage errors; retain the existing autosave interval and request limits.

## Impact
Canvas persistence and image submission. No server/image proxy changes. Old builds cannot read post-migration changes: rollback requires export from the new build, not simply restoring the old bundle. Initial hydration still reads all projects; single large-project cloning remains a potential cost.

## Approval
User explicitly selected B. Implementation is authorized; this turn does not publish production changes.
