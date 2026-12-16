## 1. Remove PPT user-facing entry points

- [x] 1.1 Remove PPT editing/outline modes and deck actions from FramePanel while preserving generic Frame operations.
- [x] 1.2 Remove PPT slideshow, PPT generation Skill/MCP entry points, and PPT explainer UI and Agent entry points.
- [x] 1.3 Remove PPTX import entry points and PPTX export actions, including comic-to-PPTX export.

## 2. Remove PPT runtime implementation

- [x] 2.1 Remove PPT outline, slide image, transition, mindmap-to-PPT, and PPT export services and their call sites.
- [x] 2.2 Remove PPT explainer orchestration, task creation, startup recovery, cancellation, and PPT-only task rendering while preserving historical task records.
- [x] 2.3 Remove PPTX parser/worker and its dependency.
- [x] 2.4 Remove PPT-only Frame metadata helpers, prompt categories, analytics labels, task routing branches, and model selection logic while preserving generic Frame and media paths.
- [x] 2.5 Remove PPT-only dependencies and build chunk configuration.

## 3. Keep specifications aligned and verify

- [x] 3.1 Remove PPT editing and outline-generation requirements and update the AI media selector requirement to exclude PPT Skills.
- [x] 3.2 Mark the pending PPT explainer addition as superseded while retaining its proposal history.
- [x] 3.3 Run the web typecheck and inspect the final diff for remaining runtime PPT entry points.
