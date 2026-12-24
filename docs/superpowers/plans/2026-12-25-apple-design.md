# Apple design on the phone: plan

**Spec:** `docs/superpowers/specs/2026-12-25-apple-design-design.md`. Behaviour and labels stay as they are, so the page tests must keep passing.

1. **Glass:** `lens.ts` (blur, `tint` per shape, hairline), `glass.tsx` (sizes), fallback in `phone-page.css`.
2. **Grabber:** `src/phone/grabber.tsx`, tests first: tap toggles, drag down collapses, drag up expands; opening another sheet or focusing a field expands. None on sheets with nothing to hide (Home/Office, arrived).
3. **Sheets:** `place-picker.tsx`, `settings-sheet.tsx`, `role-sheet.tsx`, `trip-parts.tsx`, `phone-page.css`.
4. **Icons:** `icons.tsx`. **Route colour:** `map-view.ts`.
5. **Verify:** tests, type check, build, every sheet on the iPhone simulator.
