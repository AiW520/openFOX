# Change: 管理多个供应商配置并修复高分辨率预览

## Why

OpenFox API 设置页目前只展示 legacy 配置，初始化兼容逻辑也会丢弃其他供应商档案，用户无法同时保存和切换多个供应商。图片生成锚点直接显示供应商原图，8K 图片在部分浏览器中解码失败。Service Worker 的更新事件也可能早于延迟挂载的提示组件，导致旧版本看不到更新按钮。

## What Changes

- 在设置页新增供应商档案列表，支持添加、编辑、删除和切换当前使用的供应商。
- 按供应商保存 API 地址、密钥、默认模型和图片/视频接口选项，并保留现有 legacy OpenFox 密钥。新增供应商使用 OpenAI 兼容的 `/models` 接口和 Bearer 密钥。
- 保留现有供应商档案、模型目录和调用预设，模型目录与默认路由继续按供应商隔离。
- 图片生成锚点在原图首次加载失败时，为预览生成边长不超过 768 像素的 WebP 缩略图，沿用现有缩略图尺寸，生成结果、下载和画布内容仍使用原图。
- 记录 Service Worker 已就绪的版本，使延迟挂载的更新提示可以回放遗漏的事件。

## Impact

- Affected specs: `openfox-api-settings`, `image-generation`, `version-update-prompt`
- Affected code: `settings-manager`, `provider-routing`, `OpenFoxApiSettings`, `ImageGenerationAnchorPreview`, `RetryImage`, `VersionUpdatePrompt`, application bootstrap
- Existing single OpenFox API configuration remains available as the legacy profile and retains its API key.
