# Public transport implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Plan, start and follow a Greater Sydney public transport trip on the phone and the glasses.

**Architecture:** A small relay adds the TfNSW key and the CORS header. `src/transit/` turns replies into journeys and follows one, beside the existing `Navigator`, which still handles roads and the outdoor walks of a transit trip. The app picks one of the two by travel mode.

**Tech stack:** TypeScript, Preact, Vite, Vitest; one Vercel function.

**Spec:** `docs/superpowers/specs/2026-12-25-public-transport-design.md`

## Global constraints

- The TfNSW key exists only on the relay. Locations are never logged, stored or put in a URL by our code, apart from the relay's request to TfNSW.
- Never switch journeys without the user. Never show a scheduled time as live: mark it `sched`; a live time older than 3 minutes counts as scheduled.
- The middle of the glasses stays empty. A menu has at most 10 items of 32 bytes.
- Car, bike and walking behave as before; their tests are not loosened.
- No commits, pushes or deployments without the user's yes.
- Each task: write the named tests, see them fail, implement, then `npm test` and `npm run typecheck` pass.

## Review focus

1. A trip across midnight or a daylight saving change: Sydney time sent to TfNSW stays right (task 1).
2. GPS jumps while underground: one stray fix must not skip a ride (task 4).
3. A refresh reply arriving after the trip ended or another journey was chosen is ignored (task 5).
4. Two rides of the same line in one journey: a refresh updates each with its own times (task 3).
5. A journey that is only a walk, and a reply with missing fields: shown or dropped, never a crash (task 2).

---

### Task 1: Relay and live data check

**Files:** create `relay/lib/trip.ts`, `relay/api/trip.ts`, `relay/check.ts`, `relay/.env.example`, `relay/package.json`; modify `tsconfig.json`, `.gitignore`; test `tests/relay/trip.test.ts`.

**Produces:** `POST /api/trip`, header `x-atlas-code`, body `TripRequest = { from: { lat, lon } | { stop: string }; to: { lat, lon }; at?: number }` (`at` in ms). `buildTripUrl(request, now): string`, `handleTrip(request: Request, env: RelayEnv, fetchFn): Promise<Response>`. Errors are `{ error }`: `code` 401, `bad-request` 400, `outside-nsw` 422, `tfnsw` 502, `tfnsw-key` 502, `tfnsw-limit` 503.

- [ ] Tests: Sydney date and time in summer, winter and just after midnight; coordinates sent as `lon:lat:EPSG:4326`; stop IDs; every error above; OPTIONS; the key goes out only in the header to TfNSW and never comes back.
- [ ] Implement, then run `check.ts` with the user's key on public places only.
- [ ] **Gate:** live times and platforms on trains. Missing: stop and ask the user. If only the refresh of a ride under way fails, update the spec first.
- [ ] Save trimmed replies as `tests/transit/fixtures/*.json`: train, change, ferry, cancelled if one can be found.

### Task 2: Journeys

**Files:** create `src/transit/journey.ts`, `src/transit/client.ts`; modify `src/config.ts`, `src/vite-env.d.ts`, `.env.example`; test `tests/transit/journey.test.ts`, `tests/transit/client.test.ts`.

**Produces:**

```ts
interface ServiceTime { planned: number; live: number | null }            // ms
interface TransitStop extends LatLon { id: string; name: string; platform: string; arrive: ServiceTime | null; depart: ServiceTime | null }
interface WalkLeg { kind: 'walk'; from: TransitStop; to: TransitStop; coords: LatLon[]; seconds: number; metres: number; inStation: boolean }
interface RideLeg { kind: 'ride'; line: string; mode: RideMode; headsign: string; tripId: string; stops: TransitStop[]; coords: LatLon[]; cancelled: boolean }
type RideMode = 'train' | 'metro' | 'bus' | 'light-rail' | 'ferry' | 'coach'
interface Journey { legs: (WalkLeg | RideLeg)[]; depart: number; arrive: number; updatedAt: number }
parseJourneys(json: unknown, now: number): Journey[]                       // at most 4
earliestArrival(journeys: Journey[]): number
fetchJourneys(request: TripRequest, relay: RelayConfig, fetchFn): Promise<{ journeys: Journey[]; error: TransitError | null }>
type TransitError = 'not-set-up' | 'offline' | 'relay' | 'key' | 'limit' | 'no-journey' | 'outside-nsw'
```

- [ ] Tests on the recorded replies: lines, platforms, live and planned times, stop counts, walks; school and on-demand buses dropped; walk-only journey kept; junk gives `[]`; each error.

### Task 3: Refreshing times

**Files:** create `src/transit/refresh.ts`; test `tests/transit/refresh.test.ts`.

**Produces:** `refreshRequest(journey, legIndex, to): TripRequest`; `mergeTimes(journey, fresh: Journey[], now): Journey`; `isLive(time, journey, now): boolean`; `changeAtRisk(journey, legIndex, now): RideLeg | null`.

- [ ] Tests: match by trip ID, then by line, stop and planned time; same line twice; unmatched ride keeps its times; live turns `sched` after 3 minutes; risk when arrival plus walk is after the next departure, or it is cancelled.

### Task 4: Following a journey

**Files:** create `src/transit/follower.ts`; test `tests/transit/follower.test.ts`.

**Produces:** `class TransitFollower { constructor(journey: Journey); journey; update(input: { fix: Fix | null; fixAgeMs: number; speed: number; now: number }): TransitStatus; next(now): void; previous(now): void }` and `TransitStatus { phase: 'walk' | 'wait' | 'ride' | 'alight' | 'arrived'; legIndex; stopsLeft; warning: '' | 'missed-departure' | 'missed-stop' | 'change-at-risk' }`. Values in `FOLLOWING`: 60 m, 150 m, 30 s, 2 min, 100 m, exactly as in the spec.

- [ ] Tests: one per transition in the spec, with and without GPS; a single stray fix changes nothing (two in a row are needed); step forward and back, and automatic following resumes from there.

### Task 5: The running trip and the plan

**Files:** create `src/transit/trip.ts`, `src/transit/planner.ts`; test `tests/transit/trip.test.ts`, `tests/transit/planner.test.ts`.

**Produces:** `TransitPlanner` with the same surface as `TripPlanner` (`state`, `points`, `chosen`, `error`, `set`, `choose`, `clear`) plus `journeys`. `TransitTrip` with `active`, `state`, `status`, `journey`, `options`, `walk: Navigator`, `start(destination, journeys, chosen)`, `stop()`, `onFix(fix, motion)`, `tick(now)`, `next()`, `previous()`, `newOptions()`, `choose(index)`.

- [ ] Tests: refresh once a minute; failure keeps the last times; late replies ignored; New options never switches by itself; outdoor walks over 100 m start a walking `Navigator`, others don't.

### Task 6: Glasses

**Files:** create `src/glasses/transit-panel.ts`, `src/transit/text.ts`; modify `src/glasses/turn.ts`, `screen.ts`, `menu.ts`; tests beside the existing ones.

**Produces:** `TurnModel` or `TransitPanelModel { big: string; small: string }` for the same container; `transitPanel(status, journey, now)`; `transitMessage(status, journey, now)`; menu actions `next-step`, `previous-step`, `new-options`, `journey`.

- [ ] Tests: the exact texts of the spec's table; `sched`; warnings; every line fits its box; the menu limit.

### Task 7: Phone

**Files:** modify `src/phone/types.ts`, `view.ts`, `plan-sheet.tsx`, `trip-sheet.tsx`, `trip-parts.tsx`, `map-view.ts`, `phone-page.css`; create `src/phone/journey-parts.tsx`; tests in `tests/phone/`.

- [ ] Tests: Transit button, disabled with stops and its note; journey cards; parts of the chosen journey; step buttons; no Add stop; the TfNSW credit; solid rides and dotted walks.

### Task 8: Wiring and simulator

**Files:** modify `src/app.ts`, `src/storage.ts`, `src/location/fake.ts`, `app.json`, `README.md`.

**Produces:** `type TravelMode = Profile | 'transit'`; `?fake=transit`.

- [ ] Tests: the mode is stored and loaded; the simulated trip has a GPS gap; no limit lookups while waiting or riding.
- [ ] Run a trip in the simulator from start to arrival, then car, bike and walking once each.
- [ ] README: key, relay, controls, limits. `npm test` and `npm run build` pass.
- [ ] Ask before deploying the relay; then set its address in `app.json` and `.env.local`.
