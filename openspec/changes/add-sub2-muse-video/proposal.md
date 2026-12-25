# Change: 适配 Sub2 全模态接口

## Why

Sub2 的文本和图片接口遵循 OpenAI 兼容协议，OpenFOX 已有通用调用链。Sub2 的 `muse-video` 则要求通过 `/videos/generations` 发送 JSON，并以 `request_id` 和 `done` 表示任务结果。当前模型发现后会把它走成通用 `/videos` multipart 视频协议，导致视频能力无法使用，工作流画布也没有复用供应商绑定。

## What Changes

- 保持 Sub2 的文本 `/chat/completions`、图片 `/images/generations` 和 `/images/edits` 走现有 OpenAI 兼容绑定。
- 为精确模型 ID `muse-video` 推断 Sub2 视频绑定。
- 按 Sub2 接入说明构造创建请求，处理任务 ID、状态、视频地址和内容下载。
- 让主画布和工作流画布都通过 Sub2 接口创建、查询和取回该模型的视频任务。
- 允许共享配置和工作流渠道编辑器保存 `https://sub-fox.aiw520.com/v1`，切换供应商时清理旧渠道凭据。
- 在视频参数界面暴露文档列出的时长、比例和参考图数量。
- 增加三类能力的路由和请求体回归测试，不增加新的供应商鉴权方式。

## Impact

- Affected specs: `provider-routing`
- Affected code: 供应商地址校验、共享视频 API、视频绑定推断、视频模型参数配置、模型适配器和工作流画布的视频服务，文本和图片沿用现有通用实现并补回归测试。
- 参数范围按当前 `outputs/Muse视频API下游接入说明.md` 的 1–15 秒、16:9/9:16、最多 4 张图片执行。

## Boundary

本次按下游接入说明把 `muse-video` 的时长限定为 1–15 秒，比例限定为 16:9 和 9:16，参考图总数限定为 4 张。Sub2 地址限定为 `https://sub-fox.aiw520.com/v1` 及其模型列表形式，其他模型通过其公开的 OpenAI 兼容文本和图片接口调用。
