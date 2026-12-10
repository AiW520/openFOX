# OpenFox 1.1.34 — 2026-10-28

Published to https://openfox.vip, release `/opt/opentu-publisher/releases/20261028021941`. Prior bundle retained at `/opt/opentu-publisher/releases/20261025041138` (1.1.33). The old bundle alone cannot restore post-migration edits; export from 1.1.34 before any rollback requiring the old data format.

Changes: atomic per-project canvas persistence; one durable preparation for multi-image slots; safe legacy migration and conflict/error handling; sequential first-use media store initialization; OpenFox entry branding; persistent Tuzi model-list metadata routes.

Validation: full publisher build, followed by a main app/typecheck/Service Worker rebuild after the startup fix; 89 workflow and 34 gateway tests. Unmodified final build passed local and production isolated Chromium migration/submission/reload checks (20 projects, 60 image nodes in the active canvas, 61 after submission, one saved attempt, no unrelated project writes, no page errors). Shared-session configuration was mocked and POSTs blocked. No paid provider generation was tested. The production sample still contained 50–92 ms long tasks.

Live version, root/deep routes, JS/CSS assets, Service Worker, admin authorization, recovery ownership, health, www redirect and both model metadata routes passed. Invalid keys return JSON 401/no-store and model-route POST returns 403. Other-project Nginx hash remains `e981e8bc6c47e0c9828ae37031ae155d52311f88d595aa08930ee0a000fe4221`.

Removed 1.1.32 and the redundant uploaded archive after verification, reclaiming 211769636 bytes (~202 MiB) of disk. Server available memory was 667 MiB, swap unused; no unrelated services stopped.

Logs: `tmp/build-1.1.34.log`, `tmp/build-1.1.34-final.log`, `tmp/deploy-1.1.34.log`, `tmp/http-verify-1.1.34.log`, `tmp/verify-canvas-online-1.1.34.log`; browser artifacts under `tmp/release-1.1.34-online/`.
