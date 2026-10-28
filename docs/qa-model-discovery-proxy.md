# Production model discovery routing repair

The configuration page requested `/__opentu_tuzi_proxy__/api/v1/models` (or `/__opentu_tuzi_session__/v1/models` for managed profiles). Vite implements these paths locally, but the production vhost lacked them, so its SPA fallback returned HTML 200. JSON parsing then failed.

The supplied credential was checked without logging or persisting its value: Tuzi `/v1/models` returned JSON 200 with 690 entries; `/coding/v1/models` returned 401. The ordinary key must not be silently moved to the coding endpoint. Direct upstream responses lacked Access-Control-Allow-Origin for openfox.vip, so changing to direct browser fetch would not resolve this production case.

Added two exact read-only Nginx routes to the fixed HTTPS upstream `/v1/models`. The caller's Authorization header is forwarded; cookies and request bodies are not, upstream Set-Cookie is hidden, and model responses are not cached. No arbitrary destination, generation route or image transfer was added. TLS verification stays enabled, with depth 5 to accept the upstream's verified certificate chain.

Applied the snippet and include to `/etc/nginx/conf.d/openfox-site.conf`; backup at `/etc/nginx/openfox-site.before-model-discovery.conf`. Nginx validation/reload passed, app and nginx remain active. Version remains 1.1.33: this is a server routing hotfix, not a frontend build. The deployment installer and both vhost templates now preserve the route on subsequent deployments.

Independent Chromium requests from the production origin verified both routes: 200 JSON, 690 models, Cache-Control no-store. Invalid bearer: 401. POST: 403. No paid generation was sent. Other project's Nginx config SHA256 remains `e981e8bc6c47e0c9828ae37031ae155d52311f88d595aa08930ee0a000fe4221`.

The separate endpoint-list warning refers to direct `/api/status` loading; existing built-in fallback sites remain available. This repair does not claim that external endpoint-list CORS warning was resolved.
