# Canvas storage refactor (option B, 2026-10-28)

## Implementation

The existing `infinite-canvas/app_state` database now holds a versioned manifest and one structured IndexedDB record per project. Each save writes only project objects whose identity changed, deletes removed project records, and commits the manifest in the same transaction. No whole-library JSON stringification occurs on this path. Initial hydration still reads all project bodies, and changing a large single project still clones that project.

Legacy `infinite-canvas:canvas_store` JSON is read once and migrated atomically. It remains untouched as a migration backup. Manifest corruption, missing records, unknown versions, read failures and failed writes do not silently reset the store. IndexedDB is required for the new atomic path; it does not switch to localStorage on write failure. Existing raw localStorage legacy data can be imported if the IndexedDB legacy key is absent.

Manifest revision checks reject writes from a stale new-version tab. The error asks users to export local edits before refreshing. Existing older builds cannot participate in this check: close/reload old tabs before rollout. Multiple active tabs are protected from silent overwrites, not automatically merged.

Multi-image preparation writes all slot attempt identities in one update/flush before returning them to the request path. Each retains a distinct identity and scope. A failed save prevents requests; cancelled or removed targets are rechecked before submission. Request limits, concurrency and retry policy are unchanged.

## Verification

89 tests across nine suites: canvas-project-storage (9), canvas-task-attempts (2), canvas-update-performance (8), native-storage (1), native-workflow-storage (5), native-task-recovery (20), native-recovery-target (31), canvas-interaction-cost (6), canvas-host-loading (7).

Coverage includes interrupted migration and retry, failed manifest write rolling back project edits, deletion tombstones, clear/reload without resurrecting the legacy backup, stale-tab rejection, unknown versions/missing records, actual Zustand hydration/flush, and eight task slots waiting for one durable commit. An unchanged-project workload writes one project body plus the manifest among 100 projects, with zero JSON.stringify calls.

Actual Chromium imported the source repository via temporary local Vite and used real IndexedDB in an isolated context. Synthetic fixture: 100 projects × 60 image nodes, 6,589,347 characters in the legacy snapshot. Five alternating complete-save measurements:

| Run | Legacy JSON + write (ms) | Incremental write (ms) |
| --- | ---: | ---: |
| 1 | 16.5 | 2.7 |
| 2 | 16.5 | 1.9 |
| 3 | 18.8 | 1.6 |
| 4 | 16.9 | 2.2 |
| 5 | 17.2 | 2.3 |

Reload and legacy-backup preservation verified. Harness/results: `tmp/canvas-storage-browser.mjs`, `tmp/canvas-storage-browser.json`. No supplier requests, user browser data, or production writes were involved. These are storage-stage measurements, not click-to-request latency, FPS, or proof that the user's canvas no longer stutters.

## Rollout / rollback

Published in 1.1.34 after a full build and compiled-page verification; see `docs/release-1.1.34.md`. Important canvases should still be exported before rollout to additional browsers. Close/reload old tabs for migration. Retain the legacy migration backup until rollout is accepted; it consumes additional local disk, not server traffic.

An old bundle reads only the legacy snapshot and cannot see edits made after migration. Rollback therefore requires exporting projects from the new build and importing them into the restored build, or a reviewed reverse migration. Do not delete the new records or represent a bundle-only rollback as lossless. Existing canvas ZIP export/import remains the supported portable backup path.


## Compiled-page acceptance

The first compiled-page test exposed simultaneous localForage store upgrades during restoration of legacy inline images (requested IndexedDB version 3 while version 4 already existed). Canvas hydration now awaits sequential initialization of the existing media/log/cache stores before releasing the canvas. This avoids competing first-use upgrades. The host also displays hydration failures instead of hiding them behind an indefinite loading message.

The final unmodified build passed local and production Chromium checks using 20 legacy projects with 60 inline images each, an isolated browser profile, mocked shared-session configuration and blocked POSTs. The active canvas persisted 61 nodes and a task attempt; all 20 projects and the legacy backup survived reload. No unrelated project bodies were rewritten during submission. Production captured three long tasks (92, 50, 52 ms); this is not a claim that all stutter is eliminated. Generation failure in the QA screenshot is expected from deliberately blocked POSTs. No paid generation or user-owned browser data was involved.
