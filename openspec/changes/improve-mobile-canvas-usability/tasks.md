## 1. Review
- [x] 1.1 Inspect existing mobile proposal, responsive toolbars and touch/editor handlers.
- [x] 1.2 Confirm affected flow/browser: home, canvas switching and overall navigation on Android Chrome/system browser.
- [x] 1.2a Confirm user-selected option A or B before implementation (A confirmed).
- [x] 1.3 Validate the selected specification with OpenSpec before implementation.

## 2. Implementation (approved option A)
- [x] 2.1 Clarify mobile home guidance and canvas switching.
- [x] 2.2 Add visible action labels and reduce header crowding in both canvases.
- [x] 2.3 Separate infinite canvas selection and explicit editing while preserving reference picking and draft creation.
- [x] 2.4 Make editor/actions usable with visible-height sizing, safe areas and competing overlays (device verification below).
- [x] 2.5 Add touch guidance and view recovery using existing viewport actions.

## 3. Verification and documentation
- [x] 3.1 Check synthetic navigation/cancel coverage, selection/edit/draft preservation and reference selection entry/return.
- [x] 3.2 Check compact portrait/landscape, reduced visible height and desktop behavior; identify phone-only checks still pending in docs/qa-mobile-canvas-usability.md.
- [x] 3.3 Update workflow todo/pending-test documents and root Unreleased after implementation.
- [ ] 3.4 Complete Android device acceptance: keyboard, physical touch/reference picking, file actions, dark theme, large documents and weak networks.
