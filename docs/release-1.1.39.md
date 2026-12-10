# OpenFox 1.1.39 — PR #1

## 范围与审查

PR：https://github.com/AiW520/openFOX/pull/1 。原提交 `37d6f37c2c7d4c40eb2078a729bbf2d6ba2b87c4`，合并提交 `785ac8022a1af2e47fd8ecdddabe200af43dda34`。

仅把启动进度条改为三张画布叠合动效，保留百分比和进度语义，增加读屏名称；减少动态效果、错误和完成时停止动画。没有发现该补丁的阻塞问题。

远程 main 与当前 1.1.38 发布线存在大量已有差异，因此发布基于 `909ecfb2`，无冲突应用 PR 的完整单文件补丁，并更新版本及日志；发布源码提交 `42da7988`。没有把其它远程差异纳入这次上线。

## 验证

- GitHub CI 在安装 Playwright 时失败：锁定版本 1.57.0 不支持 runner Ubuntu 26.04，项目测试尚未执行。未宣称远程 CI 全绿。
- 本机早期构建因内存不足失败；释放内存后使用 3072 MiB Node 堆、8 MiB semi-space、GOMAXPROCS=2 完成完整生产构建（约 4 分钟）。使用 VITE_PUBLISHER_MODE=1、VITE_BASE_URL=/；未使用失败产物或非压缩回退包。
- `vite build --config apps/web/vite.config.ts`、`vite build --config apps/web/vite.sw.config.ts`、`tsc -p apps/web/tsconfig.app.json --noEmit`、`node scripts/validate-startup-bundle.js` 均通过。
- 浏览器验证：三张画布、82% 进度、减少动态效果禁用动画、错误后停止并显示重新加载、完成后移除启动层、390px 手机布局、完整生产包进入自由及无限画布。
- 本地 HTTP 版本、入口、深层路由、JS/CSS、SW、预缓存清单、更新日志均成功，资源哈希一致。
- 原有 Sass 弃用、大分包和动态/静态导入警告保留；没有付费调用模型，未重新运行与此次 HTML 改动无关的完整供应商测试套件。

## 发布

本机编译和打包，服务器校验 SHA256、解包到独立目录、保留旧哈希资源、原子切换 current，仅重启网页服务并检查健康，失败自动回滚。不在服务器安装依赖或编译。

发布包、日志及验收证据保存在 `tmp/release-1.1.39/`。回滚基线：`/opt/opentu-publisher/releases/20261119145353`（1.1.38）。

已于 2026-11-24 部署，current 指向 `/opt/opentu-publisher/releases/20261124143037`。发布包 SHA256：`8dedd1b5c6b45905edc8b473d6e5266a95bc02020ad589a37969b5ee9d03a92f`。旧哈希资源保留 1097 个。

线上 HTTP/静态哈希核验通过，健康接口成功、匿名管理配置 401、www 跳转 301，服务 active。浏览器起初受 1.1.38 SW 控制，新 worker 安装完成后离开站点再打开，自然激活 1.1.39，确认新版动画样式与画布均加载；未清除缓存或本地数据。
