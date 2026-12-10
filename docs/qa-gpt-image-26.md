# GPT Image 2.6 接入验证

## 范围

用户批准方案 A：当前 OpenFox 前端接入 `gpt-image-2.6-flare`、`gpt-image-2.6-sunburst`、`gpt-image-2.6-1k`，继续使用 `https://api.openfox.vip/v1`。后续用户批准部署与旧版清理，已发布为 1.1.36；API 服务端未改动，详见 `docs/release-1.1.36.md`。

附件中的历史测试针对兔子 API，只能作为请求兼容性参考。OpenFox 公开 `/api/pricing` 在本次检查中列出了三个型号及 `image-generation` 端点，但这不证明某个令牌具备权限或真实调用成功。

## 实现

- 共享目录识别准确型号；动态发现即使返回文本类别也保留图片分类；双画布沿用已有模型排序。
- 生成使用 `/images/generations`，参考图编辑使用 multipart `/images/edits`；默认 `response_format=b64_json`。保留数量控制，参数展示不继承旧版尺寸、画质、输入保真度、输出格式和规划强度。
- 已保存的旧版尺寸/质量/格式参数不会带入新型号请求；主动传入 SVG、markup、complexity 或 `output_format=gif` 会在请求前提示不支持。GIF 通过提示词明确要求，不自动改写提示词或自动重试付费任务。
- 复用现有 MIME 识别工具，修复工作流通用响应把 Base64 全标成 PNG 的问题。
- GIF 不生成静态画布缩略图，不进行静态参考图压缩或自动超分；手动超分在提交前停止并保留原件。
- 修复无限画布单图/批量图和图片工作台下载命名：优先使用原始 Blob MIME，再使用元数据和 URL。

## 定向测试

单 worker、threads pool 的 9 个测试文件共 81 项通过：

- `gpt-image-26.test.ts`：10 项，含三型号目录、错误类别纠正、双画布参数、生成/编辑请求与 GIF MIME。
- `image-size-quality-resolver.test.ts`：27 项，旧型号尺寸规则回归。
- `native-models.test.ts`：10 项。
- `image-thumbnail.test.ts`：4 项。
- `image-enhancement.test.ts`：6 项。
- `native-api-bridge.test.ts`：9 项。
- `openfox-config.test.ts`：5 项。
- `image-download-format.test.ts`：6 项。
- `native-image-result-storage.test.ts`：4 项。

测试环境有既存的 IndexedDB 缺失提示；上述断言均通过。较广测试集合中的 `runtime-model-discovery`、`image-routing-adapter-integration` 和旧 GPT 适配器测试仍包含兔子渠道、旧恢复行为的预期，与当前工作区已经迁移到 OpenFox 的行为冲突；不能据此声称全套测试通过。

## 浏览器验证

使用 ego-browser 的独立测试页面及本地 Vite 服务，模拟模型目录和图片响应。用于返回的 GIF 是本地生成的 64×64、两帧循环测试文件，不是模型生成作品。

- 设置页面可发现三个型号；无限画布和自由画布模型列表均可选择它们。
- 无限画布选 flare 后，参数显示为图片数据与数量；捕获的请求准确包含模型 ID、提示词、`response_format=b64_json`、`n=1`，没有尺寸、画质或 PNG 格式强制项。
- 结果正常插入无限画布；重开页面后仍能读取 64×64 原件。
- 首次下载发现文件实际为 GIF、但名称为 `.png`；修复后浏览器下载名为 `.gif`。
- 下载的原件与输入 GIF 字节一致，并经 Pillow 确认为 GIF、两帧、循环播放。
- 自由画布列表可选三个型号并显示 GIF 提示；尝试模拟生成后浏览器渲染进程无响应，未确认该路径的端到端完成，保留为待验收项。

## 验证限制与后续

- 没有使用 OpenFox 真实令牌进行付费生图；不得把本地模拟验证写成三个型号真实可用。
- 初次全项目 TypeScript 检查因内存不足退出；后续单进程 2 GiB 堆限制检查通过，前端及 Service Worker 生产构建均通过。
- 发布轮次 ego-browser 连运行时就绪诊断也没有响应，未进入浏览器页面，因此没有补齐自由画布端到端验收。线上 HTTP、入口资源哈希、版本和服务健康检查通过，不能代替交互验收。
- OpenSpec CLI 不可用，严格 CLI 校验待补。
- 大批量动图仍需测量浏览器解码和内存成本；本次不引入未经确认的并发、超时或重试上限。
- SVG、圈画编辑和规划强度仍为后续服务端/渠道验证事项；不硬编码历史价格、固定尺寸或速度承诺。
