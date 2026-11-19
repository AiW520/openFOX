## 1. Public runtime
- [x] 1.1 Remove the public PublisherGate and Tuzi startup synchronization.
- [x] 1.2 Set and normalize the OpenFox `/v1` base URL.
- [x] 1.3 Restrict configuration editing to the OpenFox API key and compatible model list.
- [x] 1.4 Use browser-direct model discovery; disable unverified request-ID recovery without resubmitting tasks.

## 2. Branding and security surface
- [x] 2.1 Remove Tuzi proxy routes, legacy CSP/redirect entries, analytics, and QR-code help UI.
- [x] 2.2 Remove public Tuzi names and migration defaults while retaining safe compatibility code where needed.

## 3. Verification and release
- [x] 3.1 Add or update focused tests for URL normalization, discovery, recovery, and migration.
- [x] 3.2 Build the production bundle and verify the local settings UI.
- [x] 3.3 Verify API CORS and public-domain flows, then update the task checklist.

## Validation notes
- Focused migration/import/recovery tests: 12 passed.
- Local browser: gate-free home and shared OpenFox settings verified from home and infinite canvas.
- New API will be deployed to another server; connection details are pending from the user. No frontend release or API routing changes are authorized by this readiness check.
- Existing API server configuration was restored; the old project continues to own its routes.
- OpenSpec CLI is not installed, so strict CLI validation remains pending.
- Final build includes TypeScript checking and passed. Scanned 573 production JavaScript files for legacy API hosts and user-facing provider labels: no matches.

## Deployment 2026-10-30
- Released 1.1.35 at `/opt/opentu-publisher/releases/20261030030024` on aliyun-server; retained 1.1.34 (20261028021941).
- Removed 1.1.33 and uploaded bundle after health checks; freed 223,599,447 bytes.
- TX-server Caddy now explicitly allows Authorization in CORS. Previous Caddyfile is backed up; local New API deployment template matches.
- Verified authenticated model discovery and a single real gpt-image-2 request (HTTP 200, 20.8 s); downloaded and decoded returned image directly (1254 x 1254).
- Browser verified home, API model discovery, free canvas and infinite canvas. Test key removed from browser settings.
- Added `/update.html` to reset only static app cache and the app service-worker registration for older cached shells, without deleting artwork/IndexedDB.
- Production HTTP checks: version, entry assets, publisher health, admin page and deep links passed. Legacy metadata proxy returns 410.
