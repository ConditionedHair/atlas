# Transport icons: plan

**Spec:** `docs/superpowers/specs/2026-12-25-mode-icons-design.md`. Each step: failing test, code, passing test. Built in one session.

1. **Data:** `JourneyPart.mode: PartMode` (`RideMode | 'walk'`) and `MODE_NAMES: Record<RideMode, string>` in `src/transit/text.ts`. A change on foot is `walk`.
2. **Drawings:** one icon per `PartMode` in `src/phone/icons.tsx`, shown with the existing `Icon`.
3. **Timeline:** `JourneyParts` starts each step with `.mode-badge`. Rides are labelled for screen readers; walks aren't, as their title already says it.
4. **Map:** `boardingMarker(ride)` in `src/phone/boarding-marker.ts` makes the element; `map-view.ts` places one at `stops[0]` of each ride of the chosen journey, and replaces them when the journey changes. The position stays on top.
5. **Colours:** `.mode-*` in `phone-page.css`, near Sydney's own but adjusted so white icons (3:1) and lines on the dark sheet stay visible.
6. **Verify:** tests, type check, build, all icons at real size, and `?fake=transit` at 375×812.

**Review focus:** a line without a name; a long line name on the map; a change within one station; choosing another journey or leaving the plan removes the old icons.
