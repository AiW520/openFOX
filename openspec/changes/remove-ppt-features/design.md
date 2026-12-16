## Context

PPT behavior is spread across the legacy canvas product. It includes outline and slide generation, Frame-based editing and playback, PPTX import/export, and an asynchronous explainer-video workflow. Generic Plait Frames also serve non-PPT canvas use cases.

The repository contains a pending `add-ppt-explainer-video-agent` change and current `ppt-editing` and `ppt-outline-generation` specifications. This removal supersedes those PPT capabilities.

## Goals / Non-Goals

- Goals: remove all user-facing PPT and PPTX features and their dedicated runtime paths.
- Goals: keep generic Frame creation, editing, sizing, and canvas behavior.
- Goals: preserve existing local documents, backups, task records, and media without destructive migration.
- Non-Goals: remove generic frames, ordinary image/video/audio generation, comic creation, ZIP/PDF comic export, or unrelated Agent workflows.
- Non-Goals: introduce a backend or administration UI.

## Decisions

- Decision: remove PPT-only UI and services end-to-end, including import, generation, slideshow, explainer tasks, and all PPTX export paths.
- Decision: retain generic Frame primitives and generic Frame layout behavior. Remove only PPT semantics such as slide ordering, PPT metadata editing, PPT transitions, and deck actions.
- Decision: leave old `pptMeta`, `pptSlideImage`, task, prompt, and media fields intact in persisted records. Do not migrate or delete user data as part of feature removal.
- Decision: stop resuming active PPT explainer tasks. Preserve their records and results as history, and ensure they cannot enter a generic video executor as if they were ordinary video tasks.
- Decision: remove `pptxgenjs` and `pptx-glimpse` only after all runtime and build references are removed. Keep unrelated comic ZIP/PDF export.
- Decision: mark `add-ppt-explainer-video-agent` as superseded by this change while retaining its proposal as project history.

## Risks / Trade-offs

- Users will lose the ability to import new PPTX files or create PPTX exports in the app.
- Existing PPT boards remain on canvas, but PPT-specific panel actions and slideshow playback will no longer be available.
- Existing explainer tasks cannot resume. Their stored records and completed outputs remain intact.
- PPT-specific conditions are interleaved with generic task, backup, Frame, and AI-input logic. Removal must preserve those generic paths.

## Migration Plan

No data migration or deletion. Remove code and dependencies, then verify ordinary Frame editing, image/video task recovery, generic Agent workflows, backup/restore, and comic ZIP/PDF export.

## Open Questions

- None. The user confirmed removal of all canvas PPT functionality, including import, explainer, generation, and export.
