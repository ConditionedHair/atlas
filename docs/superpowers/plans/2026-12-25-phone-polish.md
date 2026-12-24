# Phone polish and direction: plan

**Spec:** `docs/superpowers/specs/2026-12-25-phone-polish-design.md`. Each step: failing test, code, passing test.

1. **Direction:** `src/location/driving.ts` (in a vehicle or not), `src/map/road-heading.ts` (nearest road), `alignToRoad` in `src/map/predict.ts`.
2. **Smooth dot:** `src/phone/glide.ts` (easing between poses), a frame loop in `map-view.ts`, `MapModel.pose()`.
3. **Keyboard:** `src/phone/keyboard.ts`, sheet layout, live suggestions in `place-picker.tsx`.
4. **Flows:** panel stack, toast with an action, `setRolePlace`/`addPlace` return the matched address, `removePlace`/`endTrip` return their undo.
5. **Look:** `phone-page.css`.
6. **Verify:** tests, type check, build, every flow at 375×812 with a simulated keyboard and drive.
