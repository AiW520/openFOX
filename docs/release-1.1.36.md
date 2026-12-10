# OpenFox 1.1.36

已按用户批准部署至 https://openfox.vip 。当前目录 `/opt/opentu-publisher/releases/20261105155756`，保留回滚目录 `/opt/opentu-publisher/releases/20261030030024`（1.1.35）。

## 变更

- 接入 `gpt-image-2.6-flare`、`gpt-image-2.6-sunburst`、`gpt-image-2.6-1k`，双画布共享模型目录及基础生图/编辑参数。
- GIF 保留真实 MIME、原始动画和下载扩展名，避免静态缩略图、压缩和超分破坏动图。
- 从当前工作区构建前端；服务端直接复用上一发布版本，未覆盖服务器密钥、私有数据、TLS 或 Nginx 配置。

## 验证

- 前轮 81 项定向测试通过；本轮全量 TypeScript 检查通过，前端与 Service Worker 生产构建通过。
- 首页、深层画布路由、版本文件、入口 JS/CSS、Service Worker、预缓存清单和更新日志均返回 200；已校验相应静态资源 SHA256 与本地生产包一致。
- `/api/publisher/health` 返回成功，匿名管理配置返回 401，www 返回 301 跳转主域。服务处于 active，进程工作目录指向新发布目录。
- 其他项目 Nginx 配置 SHA256 仍为 `e981e8bc6c47e0c9828ae37031ae155d52311f88d595aa08930ee0a000fe4221`；admin.openfox.vip 和 api.openfox.vip 首页本次均返回 200。
- 上传压缩包 SHA256：`3f3bbf62a2dfe4c3d82f8342df337f8816fdb987f96cee0a75d30504f8b0bccf`，远端解包前校验通过。

没有调用真实 OpenFox 付费生图。前轮无限画布模拟生成、GIF 恢复及下载通过；自由画布完整生成未验收。本轮浏览器自动化连运行时就绪诊断也未返回，已停止该诊断，不能将 HTTP 检查表述为交互验收通过。

## 清理

新版本检查通过后删除 1.1.34 目录 `/opt/opentu-publisher/releases/20261028021941` 和本次上传临时包；释放文件内容共 235780239 字节（约 225 MiB）。保留 1.1.36、1.1.35 和既有管理脚本；没有清理用户数据、配置或其他项目。

构建、HTTP 检查、部署清单和清理结果位于 `tmp/gpt-image-26-qa/`；功能验证细节见 [GPT Image 2.6 验证记录](qa-gpt-image-26.md)。
