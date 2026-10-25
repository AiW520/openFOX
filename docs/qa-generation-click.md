# Desktop generation click diagnosis

Approved option A: measure the current path and make focused changes. Published as 1.1.33 to https://openfox.vip after the full publisher build, including typecheck and Service Worker, succeeded.

## Live diagnostic evidence

An isolated Chromium context opened https://openfox.vip with a synthetic 60-image canvas. Instrumentation captured timing/size/count only, never settings values or credentials. Outgoing POSTs were intercepted before forwarding; no paid generation was sent.

In the diagnostic sample, canvas serialization was ~0.3ms, one small reference read ~3.2ms, and the app_state write callback ~179ms (this includes main-thread scheduling). A 121002-character model-settings value was serialized 3497 times. The captured stack entered settingsManager.cloneValue through readNativeModels during native task preparation. Counts were grouped by output length, so the first stack does not establish the origin of every call in that bucket. The overall ~19.9s observation window includes automation, lazy loading and intercepted-request/error work and is not a click latency metric.

Code review confirmed routeIdentity and generateNative both called the full readNativeModels path. That path describes every configured model and resolves each model's adapter/context/video variants, repeatedly deep-copying provider settings. This is unnecessary when submitting one selected model.

## Change

readNativeModels now accepts an optional channel/model/capability selection. It filters before parameter description and adapter enrichment. Generation and task route validation use that selection; settings/catalog UI still requests the complete catalog. There is no cross-request cache, so changed credentials, missing models, disabled channels and current adapter contracts still apply. No changes to persistence schema, retries, concurrency, request budgets or image proxy behavior.

Closed built-in media editors no longer cause unused mention-list construction. The active editor, text nodes and plugin nodes retain their reference lists. The separate repeated full-save cost for multiple image slots is recorded but deferred: this batch addresses the measured catalog bottleneck first.

## Actual-source browser comparison

A separate local Vite server and headless Chromium imported the real source modules. A synthetic provider contained all 107 built-in models and a non-working test credential. No application request was sent. After warming imports, the same browser alternated full-catalog and selected gpt-image-2 reads three times:

| Run | Full catalog | Selected model | JSON calls (full / selected) |
| --- | --- | --- | --- |
| 1 | 412.3ms | 12.8ms | 2000 / 20 |
| 2 | 386.6ms | 9.4ms | 2000 / 20 |
| 3 | 386.4ms | 11.1ms | 2000 / 20 |

Serialized characters per read: 4,583,724 → 48,864. These are model-preparation stage measurements, not end-to-end generation speed or user-device FPS. Local artifacts: tmp/generation-catalog-browser.json, tmp/generation-catalog-browser.mjs, tmp/canvas-online-generation-stacks/stages.json. The browser harness uses the actual source modules through Vite, not a mock implementation.

## Regression

103 tests passed across nine suites: native-models-runtime (4), native-models (10), native-task-recovery (20), native-api (16), native-workflow-storage (5), canvas-interaction-cost (6), canvas-resource-snapshot (3), native-parameters (8), native-recovery-target (31).

Tests compare selected image/video contracts against the full catalog, preserve channel-specific conditional parameters, reject absent models/wrong capabilities and re-read settings after removal. Existing task recovery, ownership, durable saves and cancellation tests pass. One pre-existing assertion expected the Tuzi GPT adapter to omit background; it also failed against HEAD before the change. The current adapter explicitly supports background, so that stale expectation was corrected. jsdom emits existing IndexedDB fallback diagnostics in parameter tests; all assertions pass.

## Remaining acceptance

The user's actual canvas and large reference images have not been sampled. Production publication and an isolated desktop preparation check are complete; user-canvas click-to-request acceptance remains pending. Mobile hardware and successful paid-provider generation are not claimed. Large-document serialization and multi-slot save repetition remain separate follow-ups.


## Production 1.1.33 verification

HTTP/version/assets/health/authorization checks passed. Independent Chromium repeated the 60-image preparation fixture against the published build. The same 121002-character settings value was serialized 27 times (~17.8ms total), compared with 3497 times (~1699.9ms) in the earlier diagnostic sample. Canvas serialization remained one ~0.3ms call; a reference read was ~3.9ms. The observation window was ~1573ms, but includes automation, lazy imports, intercepted network/error work and a 500ms wait, so it is not a click-to-provider latency claim. Eight long tasks (51–229ms) remain; this does not establish that all stutter is fixed. Two POSTs were blocked in the browser; no test POST was forwarded. Artifacts: tmp/canvas-online-release-1.1.33/stages.json and tmp/generation-release-1.1.33.log.

Deployment: /opt/opentu-publisher/releases/20261025041138; rollback: /opt/opentu-publisher/releases/20261024104237. Removed 1.1.31 and the new redundant upload archive, reclaiming 199197919 bytes (~190 MiB). User data and the other project's configuration were preserved.
