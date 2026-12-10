# Design and evidence

## 已确认的代码路径
- `project.tsx` 拖动帧内创建 previewNodes 并再次 map 更新 nodes。
- `mentionReferencesByNodeId` 依赖整个 nodes 数组，对每个节点调用引用解析；位置变化也会重算。
- `renderNodePanel` 依赖 nodes 和引用列表，作为所有可见 CanvasNode 的 prop 传入，使 React.memo 难以隔离拖动影响。
- CanvasNode 接收每次变化的 scale；图片预览选择、尺寸调整等需要缩放，但不代表所有内容都应重绘。
- `prepareCanvasAttempt` 在请求前等待 flushCanvasStorage；底层 JSON.stringify 序列化整个 projects 集合。此持久化保障不可直接删掉。
- `hydrateNodeGenerationContext` 通过 Promise.all 转换全部参考图。

## 方案对比
| 方案 | 实现复杂度 | 运行性能 | 扩展性 | 维护难度 | 潜在坑点 |
| --- | --- | --- | --- | --- | --- |
| A 定向重构 | 中 | 减少拖动/缩放关联渲染与生成准备重复工作 | 中高 | 中 | 依赖失效、回调旧数据、缩放命中偏差 |
| B 大范围重构 | 高 | 可进一步降低多项目存储与大型文档成本 | 高 | 高 | 数据迁移、恢复、撤销和插件兼容 |

## 验证原则
先固定节点数、图片尺寸、连接数和项目数，分别记录拖动帧时间、无关节点渲染次数、引用重算次数、生图点击至准备提示/请求发出的阶段耗时。不把单元测试计数换算成真实 FPS 或提速百分比。

必须验证：原图尺寸不变、撤销/重做、群组拖动、连接命中、触摸与缩放锚点、取消准备、保存失败阻止发请求、重复点击不重复计费、生成结果归属。手机和桌面真实浏览器验收仍必需。
