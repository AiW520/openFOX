# 画布局部性能优化（A）

## 范围与结论

用户批准先测量、局部重构。此次确认并消除了无限画布的三类重复工作；数据格式、数据库键、400ms 保存防抖和 500ms 视口保存间隔保持原值。未采用双引擎常驻或按项目拆分存储。

## 可重复基线

相同 Vitest/jsdom 工作负载，在修改生产代码前运行，再在修改后运行。计数来自实际 store 与 InfiniteCanvas 组件；存储适配器为 mock，动画帧由测试驱动，不是安卓实测延迟或 FPS。

| 工作负载 | 修改前 | 修改后 |
|---|---:|---:|
| 已保存且未变化的文档，再 flush 20 次：写入次数 | 20 | 0 |
| 相同坐标视口 patch 20 次：store 通知次数 | 20 | 0 |
| 上述相同 patch 等待原防抖后：写入次数 | 1 | 0 |
| 同一帧滚轮事件 20 次：视口发布次数 | 20 | 1 |

原实现运行新断言时有 4 项预期失败，获得以上基线。修改后全部通过。没有把工作次数减少换算成页面提速百分比。

## 实现

- 相同项目 patch 保持原引用和 updatedAt，避免无意义的通知、序列化及写盘。
- 同一快照复用正在进行或已经完成的保存；调用方仍等待实际写盘。写盘失败清除去重标记，下一次 flush 可重试；不同快照保持顺序。清空存储时失效去重标记。
- 画布页面只订阅其实际使用的项目标题，避免视口/内容持久化后再次因整个项目对象变化重绘。稳定 viewport 回调，减少全局触摸监听器反复解绑与绑定。
- 滚轮复用已有动画帧队列，累积所有缩放增量并使用每次事件的位置作为锚点；浮层滚动继续隔离，卸载取消未执行帧。
- 审查已有 entry loader、取消切换和惰性挂载：保留既有策略。进入 host 的重复 flush 现在可复用同一快照；这不等于消除重新挂载成本。

## 回归命令

```powershell
pnpm exec vitest run --config packages/drawnix/src/workflow-mode/web/vitest.config.ts tests/canvas-update-performance.test.tsx tests/mobile-navigation.test.tsx tests/native-workflow-storage.test.ts tests/home-canvas-draft.test.ts
node node_modules/vitest/vitest.mjs run apps/web/src/app/use-entry-transition.test.tsx apps/web/src/app/experience-navigation.test.ts apps/web/src/app/experience-version.test.ts --environment jsdom
pnpm dlx @fission-ai/openspec validate optimize-canvas-update-cost --strict
```

新增 8 项回归覆盖去重、并发等待、失败重试、不同快照排队、恢复旧内容、清空后重写、累计滚轮缩放/锚点、浮层隔离及卸载。已有触摸导航 4 项、生成持久化边界 5 项、首页草稿 4 项通过。首页草稿测试仍有既有 jsdom indexedDB 缺失日志，不算真实数据库验收。

入口加载/取消、经验版本与 URL 导航另有 15 项通过，共 36 项不同用例通过；OpenSpec 严格校验及 diff 空白检查通过。遵循项目规则未执行类型检查或生产构建。

本地独立浏览器已打开首页、自由画布和原无限画布项目；滚轮操作使缩放从 91% 到 181%，反向操作恢复 91%。未创建节点或提交生成。开发服务重新启动后的冷编译及测试文件修改触发过整页重载，因此本轮不报告浏览器切换耗时改善。

## 限制及后续验收

真实改动仍会序列化全部项目，数据量大的绝对成本尚未消除。页面局部状态仍会随视口更新；此次只消除多余订阅与回调抖动，不宣称整个页面渲染隔离已完成。

待在安卓 Chrome/系统浏览器和生产资源上测量首次进入、重复切换、拖动/缩放帧时间、已有大型项目保存、真实撤销/重做、断网恢复与内存。开发服务器冷编译与工具等待不作为用户延迟基线。未执行生产构建、提交、推送或部署。
