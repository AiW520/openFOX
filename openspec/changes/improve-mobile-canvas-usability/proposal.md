# Change: Improve mobile canvas usability

## Why

The existing mobile workbench exposes core functionality, but its two canvases use different tool discovery patterns. The infinite canvas dock has icon-only actions, its host uses two header rows, and tapping a node immediately opens its editor. The free canvas hides most tools behind a collapsed toolbar. The home still displays desktop keyboard guidance on compact screens.

These are findings from code inspection, not a claim of phone testing. The local preview was unavailable during inspection. The user confirmed that home, canvas switching and overall navigation are the main affected flows, using Android Chrome or a system browser.

## Approval

The user explicitly selected and confirmed option A. This follows the implemented `add-mobile-workbench` change and reuses its business logic.

## Options

| Dimension | A: Improve existing mobile interaction (recommended) | B: Layout and labels only |
| --- | --- | --- |
| Implementation complexity | Medium: tools, selection/editor interaction, sheets and keyboard layout | Low: scoped responsive styles and labels |
| Runtime performance | Reuse engines/services; keep gesture rendering within the existing animation-frame scheduling; measure regressions | Small layout cost; underlying interaction remains unchanged |
| Extensibility | Common action vocabulary with engine-specific controls | Existing divergent controls continue |
| Maintenance | Moderate initial work; one business implementation per existing service | Low initially; separate mobile interaction issues remain |
| Pitfalls | Reference picking, node dragging, editor drafts and viewport changes need regression checks | Cannot resolve unintended editor opening or gesture ambiguity |

## Proposed scope for A

- Prioritize the confirmed Android journey: make the home start action clear, explain the purpose of the two canvas entries, identify the active canvas and keep switching and returning home discoverable. Check transition feedback and document preservation; report measured behavior rather than promise faster loading without evidence.
- Make frequent mobile actions visible with Chinese labels. Expose creation, upload and view recovery without relying on hover tooltips; retain engine-specific drawing tools.
- Reduce mobile header crowding and preserve clear home/canvas switching. Use the existing theme, including the approved ivory free canvas.
- On the infinite canvas, separate selection from editing: tapping selects and exposes an explicit edit action; creating a draft may still open its editor. Keep reference picking distinct from ordinary selection.
- Keep forms scrollable and the generation action reachable with the software keyboard. Coordinate editor/tool/resource overlays using existing mechanisms.
- Replace desktop keyboard instructions on the mobile home with touch guidance. Provide a dismissible explanation of existing pan/pinch behavior and a clear view recovery action.
- Check gesture cancellation and pinch behavior over populated canvases before changing gesture semantics. Any additional gesture changes require an explicit design update.

## Constraints and risks

Reuse current nodes, task queue, providers, permissions and persistence. No new dependencies, credentials handling, paid generation, data migration or publishing is needed. Avoid a second copy of business logic. Verify node dragging, reference selection, unsent drafts, rotation, theme and keyboard behavior. Large media documents require separate performance evidence; this proposal promises no unmeasured speed improvement.

## Validation

Focused interaction coverage where behavior changes, independent browser checks at 360/390 px and phone landscape, plus desktop regression checks. Prioritize Android Chrome and the user's system browser for the home-to-canvas, cross-canvas and return-home journey. Keyboard, browser-back and file-save behavior require device-specific verification; emulator screenshots alone do not establish that result. Safari/WeChat checks are outside the first acceptance target unless requested.

## Impact

Affected capability: mobile-workbench. Affected areas: home guidance, canvas hosts/toolbars, infinite canvas selection/editor flow and scoped compact styles. Deployment and repository push are outside this change.
