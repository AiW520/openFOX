# Change: Move the public workbench to OpenFox API

## Why
The public OpenFox workbench still depends on the legacy Tuzi platform gate, proxy routes, and provider-specific recovery paths. This adds startup work, exposes the wrong service identity, and prevents browser clients from using the new `api.openfox.vip` endpoint directly.

## What Changes
- **BREAKING** Make `https://api.openfox.vip/v1` the only public API base URL and require users to enter their own API key in the browser.
- Remove the public platform access-code gate, shared Tuzi session/bootstrap flow, Tuzi proxy URLs, QR-code help UI, and Tuzi analytics/branding from the public workbench.
- Make model discovery and image recovery use browser-direct requests to OpenFox.
- Keep the publisher/admin service isolated from the public workbench and preserve its existing administrative route.
- Add a migration path that removes legacy Tuzi profiles while retaining user model selections where possible.

## Impact
- Affected specs: public API configuration, runtime model discovery, image recovery, workbench startup.
- Affected code: `apps/web`, workflow configuration and API services, Vite headers/proxies, settings migration.
- Deployment prerequisite: `api.openfox.vip` must allow CORS origins for `https://openfox.vip` and `https://www.openfox.vip`.
