# OpenFox 1.1.33

发布 https://openfox.vip ，优化电脑点击生图时的模型参数准备，仅解析当前渠道/模型/能力，减少关闭的内置媒体编辑器引用计算。保留最新凭据/参数校验、生成前落盘和图片直连策略。

完整 `pnpm publisher:build` 成功，包含类型检查、管理页、主站及 Service Worker；此前 103 项回归通过。仍有既有 Sass、CSS 嵌套兼容、分块及 Browserslist 警告。

当前目录 `/opt/opentu-publisher/releases/20261025041138`；回滚为 1.1.32 `/opt/opentu-publisher/releases/20261024104237`。删除 1.1.31 目录与本次上传压缩包，共 199197919 字节（约 190 MiB）。清理后可用内存约 740MB、Swap 为零；编译包清理主要释放磁盘，不将内存变化归因于删除文件。

首页、管理页/分块、深层路由、Logo、favicon、Service Worker、健康接口和版本 1.1.33 检查通过；匿名管理 401、错误 Origin 403、无归属恢复查询 403。另一项目配置 SHA256 保持 `e981e8bc6c47e0c9828ae37031ae155d52311f88d595aa08930ee0a000fe4221`，admin.openfox.vip 200，api.openfox.vip 保持既有 404。

线上 Chromium 60 图独立场景再次点击生图：同尺寸模型目录序列化 3497 → 27 次；仍有 51–229ms 长任务，不能承诺完全不卡。所有测试 POST 在浏览器层拦截，未发付费生成。详细测试范围与限制见 `qa-generation-click.md`。
