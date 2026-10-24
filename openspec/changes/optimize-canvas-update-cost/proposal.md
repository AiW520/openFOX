# Change: Reduce redundant canvas updates

## Why
The user approved option A: measure and make focused performance changes. Existing lazy entry loading, viewport culling and media leases already address important costs. Remaining observed code paths write unchanged snapshots, subscribe the canvas page to entire project updates, and publish every wheel event.

## What Changes
- Measure deterministic save, subscription and wheel-update counts before and after changes.
- Skip unchanged project updates and reuse the pending/completed save for the identical immutable snapshot; retry failed saves and preserve ordered durability before generation.
- Subscribe the page only to the project title it consumes and stabilize the viewport callback.
- Coalesce wheel events within the existing animation-frame scheduling while preserving their accumulated zoom and pointer anchor.
- Review entry initialization and validate navigation using existing tests. Retain lazy mounting to avoid keeping both engines alive on phones.

## Impact
- New spec: canvas-update-performance.
- Affects workflow canvas store, canvas page and InfiniteCanvas navigation.
- Keeps storage keys/schema and existing debounce intervals. No migration, generation API changes or production deployment.
- Approval: user explicitly chose A in this conversation.
