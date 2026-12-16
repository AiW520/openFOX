# Change: 增加界面主题色预设

## Why
传统画布和工作流沿用各自的默认配色。用户希望在保留原有外观的同时选择个性化主题色。

## What Changes

- Add the original appearance and five local presets for bay blue, jade teal, iris, rose and slate.
- Apply presets to editor backgrounds, grids, node surfaces, toolbars, selections and focus indicators in both canvas experiences while preserving light and dark mode.
- Store only a validated preset identifier. Keep artwork, exported colors and semantic status colors unchanged.
- Show the same preset picker in legacy canvas settings, workflow desktop controls and mobile controls.

## Impact
- Affected specs: ui-color-system。沿用 update-ui-color-system 的共享变量，默认橙色继续有效，用户主动选择时才覆盖强调色。
- Affected code: 设置、共享 CSS 变量、工作流 Ant Design 主题。切换不写入作品，不需要后端迁移。
