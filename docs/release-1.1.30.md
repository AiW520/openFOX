# OpenFox 1.1.30 发布记录

本版包含 OpenFox 名称和狐狸 Logo、管理控制台改版、手机首页及双画布操作、画布重复保存和同帧缩放优化。

## 构建与验证

- `pnpm publisher:build` 成功，包含管理页、站点完整类型检查、生产静态资源及 Service Worker。
- `pnpm publisher:test`：31 项通过。
- 本地真实网关验证 5 个管理页编译资源和 Logo 均可访问；补充 `.mjs` 分块路由及 JavaScript MIME，避免管理页模型编辑器加载失败。
- 修复手机工具栏对尚未初始化画布的访问：未就绪时禁用操作，并在事件回调内检查。
- 移动端和性能专项验证见 `qa-mobile-canvas-usability.md`、`qa-canvas-update-performance.md`。
- 构建仍有 Sass 弃用、旧浏览器 CSS 嵌套兼容及分块警告。本轮无浏览器交互工具，未完成生产页面视觉验收、安卓真机或真实模型调用验收。

## 部署

目标为 `https://openfox.vip`，管理页为 `/publisher`。沿用独立 Nginx 站点和已有网关数据及凭据；另一个项目的 `admin.openfox.vip`、`api.openfox.vip` 配置不变。

部署目录：`/opt/opentu-publisher/releases/20261024093131`，`current` 已切换，网关服务 active。部署前版本目录 `/opt/opentu-publisher/releases/20261017085414` 保留用于回退。

线上 HTTP 检查通过：版本号 1.1.30；首页、管理页、深层画布路由、Logo、favicon、Service Worker、管理页全部 5 个编译资源均为 200；脚本 MIME 正确；健康接口正常；匿名管理配置为 401，错误 Origin 登录为 403；www 重定向至主域。

另一个项目 admin 根路径仍为 200，api 根路径仍为既有 404（不等于全部 API 功能验收）。`/etc/nginx/conf.d/openfox.conf` SHA256 前后均为 `e981e8bc6c47e0c9828ae37031ae155d52311f88d595aa08930ee0a000fe4221`。

已仅删除两个旧压缩包 `bundle-20261008073041.tar.gz`、`bundle-20261008100827.tar.gz`，合计 49,766,421 字节（约 47.5 MiB）。当前版本、上一版回退目录、站点数据与凭据保留。
