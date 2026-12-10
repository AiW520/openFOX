- [x] Add shared token guidance and stop missing-token submissions.
- [x] Distinguish invalid credentials from balance errors.
- [x] Add API console canvas entry with mobile fallback and translations.
- [x] Verify tests, type checks, and browser behavior.

## Verification
- Browser: both canvases open shared settings on missing credentials; cancelling retains the prompt and does not start generation.
- Tests: missing/invalid credentials, balance distinctions, URL credential removal, native preflight, API console desktop/mobile entry.
- API console: production build, typecheck, targeted lint and format checks.
- Canvas: TypeScript check. OpenSpec CLI is unavailable; delta structure reviewed manually.
- Not deployed. API console has unrelated pending work; publish only after isolating/reviewing that release.
- API console authenticated page was not manually tested after login; unauthenticated route redirects to sign-in and component behavior is covered by tests.

## UI reuse
- API entry reuses Main, Button, EmptyState, LoadingState and useMediaQuery. Existing chat preset embeds depend on token templates and do not supply mobile standalone behavior, so this dedicated feature composes the shared components instead.
- The fixed cross-origin iframe retains its origin for IndexedDB and enables scripts. It remains cross-origin to the parent; sandbox disables top-level navigation. No token is transferred through URL or postMessage.
