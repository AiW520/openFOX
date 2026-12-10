# Infinite canvas drag and generation preparation

Approved option A was built and deployed as OpenFox 1.1.32 to https://openfox.vip. The full publisher build (including typecheck and Service Worker) passed.

## Deterministic workload

| Scenario | Before | After |
| --- | --- | --- |
| Actual CanvasNode image body updates over 20 zoom steps, 300×200 image, scale 0.5–0.7 | 20 | 0 |
| Conversions for 8 reference records sharing one stored image | 8 | 1 |

These are jsdom work counts, not browser frame rates or latency percentages. Baseline tests were run against the old implementation and failed the new expectations; local logs are in `tmp/canvas-interaction-baseline.log` and `tmp/canvas-interaction-after.log`. A 50-node resource-snapshot harness also verifies that 20 position-only updates preserve reference output and reuse the array identity (zero resource-cache invalidations).

## Changes and guarantees

- Resource snapshots ignore built-in geometry only; title, metadata (including group membership), type, order and membership still invalidate them. Plugin nodes retain their full identity. Rendering and hit testing continue to use current geometry.
- Drag frames reuse the computed node array. Hidden node panels no longer receive the changing editor callback; the desktop editor hides during drag.
- Image content is memoized by the existing preview tier; crossing the 768-device-pixel threshold updates quality. Exact scale remains available to geometry and plugin controls.
- Reference conversions are shared only within a submission; IDs and order remain intact. There is no persistent base64 cache. Failed preparations can be retried.
- Preparation yields to allow feedback to paint and can be canceled. Reference conversion is inside the normal error/finally path. Repeated submission for an active origin is ignored.
- Generation still waits for durable task storage. No storage schema, concurrency, timeout, original-image size or server image-transfer policy changed.

## Validation

Seven targeted Vitest suites: 50 tests passed. Suites: canvas-interaction-cost, canvas-resource-snapshot, canvas-update-performance, mobile-navigation, native-workflow-storage, native-image-result-storage, native-task-recovery. Coverage includes preview threshold changes, updated image data and callbacks, cancellation, failed preparation retry, group/plugin cache invalidation, wheel anchors, storage failure and task recovery.

## Remaining acceptance

An isolated Chromium session loaded the live production site and exercised a 60-image fixture (1024×1024 source images, 200×200 canvas nodes), 60 drag movements and 20 Ctrl-wheel events. The 1.1.32 run had no page exceptions; its median frame interval was 16.7ms and p95 was 16.8ms. The corresponding 1.1.31 sample had p95 66.7ms, but that baseline overlapped the local production build, so this is not a controlled speedup measurement. Reports and screenshots are under tmp/canvas-online-before-zoom and tmp/canvas-online-after. Android hardware, group dragging, connections, undo/redo and large-project save latency still need device acceptance. The full project collection is still serialized for persistence; distinct reference images still require conversion. This focused refactor does not eliminate all large-document or image-decoding cost. No billable generation was sent for testing.


## Live interaction acceptance

Final Chromium run: 198 sampled frames, median 16.7ms, p95 16.8ms, one frame above 50ms, no page errors. Starting generation showed the busy control in 318ms (includes Playwright click overhead); a mutation observer saw the preparation label. Confirming stop restored the generate button. One POST was intercepted by the browser test and aborted, so no paid request was forwarded. This validates preparation/cancellation, not provider throughput or a successful image response.

A separate mobile-emulated Chromium context (390×844, touch enabled) opened the production canvas, had no document-level horizontal overflow, and touch dragging moved a node by 36×24 CSS pixels. The resized desktop page also displayed the mobile editor correctly. The node toolbar is horizontally clipped/scrollable in this narrow layout; no claim is made that every mobile UI detail is optimal. These are browser emulation checks, not Android hardware measurements.
