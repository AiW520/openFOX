## Context

Provider profiles, model catalogs, and invocation presets already exist in the request-routing layer. OpenFox settings currently edits only the legacy profile, and `ensureLegacyCompatibility` replaces the rest of the profile and catalog lists during normalization.

## Decisions

- Use `ProviderProfile` as the saved supplier record. Store each profile's default model choices and media endpoint overrides on that profile.
- Discover models from each configured HTTPS OpenAI-compatible `/models` endpoint using that profile's Bearer key. Keep the existing Tuzi managed-session and proxy routes intact.
- Keep the existing legacy OpenFox profile so existing credentials and calls keep working. Normalize it in place and append it only when missing, preserving provider profile order so encrypted API keys retain their storage paths.
- On profile selection, discover that profile's models when needed and update the active invocation preset's routes to the profile's saved defaults.
- Keep image downsampling limited to image-generation anchor previews. Request a thumbnail only after the original image fails to load, and fall back to the supplier URL when cross-origin access or decoding prevents thumbnail creation.
- Store the pending Service Worker update version on the page and replay it when the prompt component mounts.

## Risks

- Thumbnail generation needs readable image bytes. Cross-origin sources without CORS permission continue using their original URL.
- A supplier may not expose every media type. When its catalog lacks a type, the current model ID is retained and routed through the selected supplier.
- Removing a supplier must also remove its model catalog, pricing cache, and saved preset references.
