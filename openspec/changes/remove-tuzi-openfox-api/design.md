## Context

The public site is a browser application. The desired architecture is browser → `https://api.openfox.vip/v1`, with the API key stored only in the current browser's existing local configuration store. The publisher gateway remains an administrative concern and must not be required to load the public workbench.

## Goals / Non-Goals
- Goals: one branded OpenFox endpoint, faster startup, no public Tuzi/platform-gate UI, direct model discovery and image recovery, safe legacy-settings migration.
- Non-Goals: changing New API business logic, modifying `admin.openfox.vip`, or proxying image bytes through the publisher server.

## Decisions
- Store the canonical base URL with `/v1` and normalize URL joining so paths are never duplicated.
- Keep only the OpenAI-compatible protocol in the public editor; the base URL is read-only and the API key is editable.
- Request-ID image recovery is disabled until the new server verifies a compatible authenticated result-query extension. Interrupted submissions are retained and never automatically resubmitted. Existing image URLs still load directly.
- Remove legacy Tuzi profiles during config hydration; preserve compatible model names and fall back to the OpenFox default channel.
- Remove public analytics and QR-code assets rather than silently sending data to a legacy Tuzi host.

## Risks / Trade-offs
- Existing local Tuzi keys will no longer be used; users must enter an OpenFox key once.
- Direct browser calls require correct CORS configuration on the API host.
- API keys are stored in browser storage by design; the UI must state this clearly.

## Migration Plan
1. Complete local frontend build and migration tests.
2. Wait for the user-provided connection information for New API on a separate server.
3. Verify API routing, TLS, CORS, `/v1/models`, and image generation before deploying the frontend.
4. Enable request-ID recovery only after verifying backend support.
5. Keep the previous release available for rollback. Do not alter the existing other project's API/admin routing.
