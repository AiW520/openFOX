## Decisions
Use immutable array identity to identify the same persisted snapshot, rather than serialize data to determine whether serialization is needed. A matching pending save must still be awaited. A rejected save is not a durable snapshot and must be retryable. Preserve write order for distinct snapshots.

The page reads only the stored project title; subscribing to nodes, viewport and chat metadata in addition causes avoidable updates after saves. Narrow that selector without moving document state or undo history.

Use the existing requestAnimationFrame queue for wheel zoom as well as touch navigation, computing each delta from the latest pending viewport. Preserve zoom limits and overlay scroll behavior. Do not introduce new timing limits or caches.

## Trade-offs and validation
Full serialization of genuinely changed multi-project state remains; per-project storage is option B and outside this approved change. Both engines remain lazily mounted to limit mobile memory. Automated workload counts isolate redundant work but do not establish production FPS or phone latency. Test concurrent flushes, failed persistence, latest content, pointer anchoring, touch navigation and entry cancellation. Keep true-device and production measurements explicitly pending.
