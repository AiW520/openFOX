# Change: 移除画布中的 PPT 功能

## Why

项目不再需要 PPT 工作流。当前 PPT 能力横跨画布 Frame 面板、AI Skill/MCP、可恢复讲解任务、PPTX 导入导出和专用提示词，继续保留会增加维护负担。

## What Changes

- 移除 PPT 大纲生成、逐页图片生成、PPT 编辑面板和幻灯片播放。
- 移除 PPT 讲解视频对话框、Agent Skill、MCP 工具、任务编排、恢复和专用任务展示。
- 移除 PPTX 导入、画布整套 PPT 导出、思维导图转 PPT，以及漫画的 PPTX 导出。
- 移除 PPT 专用提示词类别、Frame 元数据和图片标记逻辑、模型筛选分支、UI 入口、事件、分析标签和专用依赖。
- 保留通用 Frame 画布元素、Frame 尺寸与排列等不依赖 PPT 的画布能力。
- 不清理用户已有画布、已导入内容、导出文件或备份。旧 PPT 元数据和历史任务保留为不可继续操作的历史数据。
- 将仍标记为进行中的 `add-ppt-explainer-video-agent` 提案明确标记为被本变更取代，保留历史记录并避免规格与实现互相矛盾。

## Impact

- Affected specs: `ppt-editing`, `ppt-outline-generation`, `ai-input-generation`
- Affected code: `packages/drawnix/src/components/project-drawer`, `components/ai-input-bar`, `components/comic-creator`, `components/task-queue`, `components/startup`, `constants`, `mcp`, `plugins`, `services/ppt`, `services/ppt-explainer`, `services/pptx-import`, `types`, `utils`, `workflow-mode` references, workspace dependencies, and `apps/web/vite.config.ts`
- Removed user-facing capabilities: importing `.pptx`, creating/editing/playing PPT decks, generating PPT slide images, generating PPT explainer videos, exporting `.pptx`
- Preserved capabilities: ordinary canvas Frames and their contents, generic image/video generation, comic ZIP/PDF export, existing saved data and backups

## Compatibility

Existing canvas documents and backups remain readable. This change does not delete stored `pptMeta`, slide-image markers, task records, or already-created media. The application will no longer expose PPT-specific editing, import, playback, generation, or export actions. Persisted PPT explainer tasks will not resume after the feature is removed; their records and outputs remain available as stored history where the generic task/history UI can display them.
