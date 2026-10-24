# OpenFox 1.1.31

本版新增两个画布的“找回原图”入口，按原请求查询，避免重复生图。共享网关校验任务归属，仅转发状态和 HTTPS 图片链接；找回的图片由浏览器直连供应商，不通过网站服务器下载或转发。正常生图链路未改变，共享模型的元数据查询仍会产生少量服务器流量。

功能回归记录见 `qa-original-image-recovery.md`，170 项不同用例通过。真实供应商的成功生成→响应中断→找回闭环、安卓真机和图片跨域仍待验收；没有以模拟接口测试代替真实供应商验证。

发布目标：`https://openfox.vip`。当前目录：`/opt/opentu-publisher/releases/20261024100823`；上一版 `/opt/opentu-publisher/releases/20261024093131` 保留用于回退。

`pnpm publisher:build` 成功，包含完整类型检查、管理页、主站和 Service Worker 构建。构建时修复原图链接对可空 metadata 的访问。仍有既有 Sass 弃用、旧浏览器 CSS 嵌套和分块警告。

线上验证通过：版本号 1.1.31；首页、管理页、深层画布路径、Logo、favicon、Service Worker 和管理页全部分块为 200；脚本 MIME 正确；网关服务 active、健康接口正常。匿名管理配置为 401，错误 Origin 登录为 403；使用独立测试会话查询无归属日志 ID 和请求 ID 均为 403，随后注销测试会话，未发起付费生图。

已核对部署网关文件 SHA256 与本地一致。另一项目 admin 根路径仍为 200、api 根路径仍为既有 404，其 `/etc/nginx/conf.d/openfox.conf` SHA256 保持 `e981e8bc6c47e0c9828ae37031ae155d52311f88d595aa08930ee0a000fe4221`。www 仍重定向主域。未更改线上凭据、模型配置或限额。
