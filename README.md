# Atlas

A personal navigation app for Even Realities G2 glasses, built on the Even Hub SDK with Mapbox data. It shows a heading-up map strip, turn-by-turn directions, and your speed next to the speed limit. Live traffic alerts come next.

The full plan is at `~/.claude/plans/i-want-to-create-functional-marble-*.md`.

## Current state: Phase 3, speed, limits, turn-by-turn and map strip

```
┌───────────────────────────┬──────────────────────────┐
│  42      ( 35 )           │ ↱  300 ft                │
│  mph                      │ 8th Avenue               │
│                           │ 10 min  2.3 mi  23:02    │
├───────────────────────────┴──────────────────────────┤
│ fix 0.8s ±5m  limit route  off 3m  map 400ms  (debug)│
├──────────────────────────────────────────────────────┤
│ ────┬───────┬────────┏━━━━━━━━━━━━━━━━━━ route       │
│     │       │        ┃        │                      │
│ ────┼───────┼────────▲────────┼───── you, heading up │
└──────────────────────────────────────────────────────┘
```

### Trips

- **Start from the phone:** search for an address or place, or paste `lat, lon`, then press **Go**. Choose car, bike or walking under "Travel by".
- **Start from the glasses:** open the context menu and pick a saved place. The menu shows the first 9.
- **During a trip:** the right side shows the next turn and its distance, the street to turn onto, then time left, distance left and arrival time. The menu can end the trip or switch to another route.
- **Off route:** after 3 fixes in a row more than 35 m from the route (or driving the wrong way along it), the app asks for a new route.
- **Offline:** the current route keeps working. Failed requests are retried after 5 s, then less often, up to once a minute.
- **Saved places:** give a name and an address, or leave the address blank to save where you are. Mapbox allows search results for temporary use only, so an address is stored as you typed it and looked up again for each trip. Use the full address, including the city.

### Speed and limit

- **Speed:** from GPS. If the phone gives no speed or heading, both are worked out from recent fixes.
- **Limit:** `--` means unknown and `NL` means no limit. More than 2 over the limit, the speed block turns solid and shows `SLOW`.
- **Where the limit comes from:** the route on a car trip. Otherwise it comes from Mapbox Map Matching, at most every 10 s, or sooner after 100 m.
- **No trip running:** the right side shows the current street and compass heading.

### Map strip

- **What it shows:** nearby roads, the route ahead as the brightest line, and you as an arrow. The map turns so that your heading points up.
- **No heading yet:** north is up, and you are a dot with `N ↑` in the corner. The first movement sets the heading, and it stays put when you stop.
- **Zoom:** three steps by speed (walking, city, fast road). It zooms out at once, and back in after 45 s of slower speed, so a red light doesn't change it.
- **Tiles:** Mapbox Streets vector tiles, only those in or right next to view. They are kept in memory, 32 at most. A tile is about 1.9 km wide, so an hour on a fast road takes a few hundred at most, and 200,000 a month are free.
- **Offline or token trouble:** roads already loaded and the route stay. If there is nothing to draw, the strip says why. Failed requests are retried after 5 s, then less often, up to every 2 minutes.

**Refresh rate.** A frame is two images. It is sent only when the picture has visibly changed, at most every 0.9 s, and it uses at most half of the link's time, so a slow link gets fewer frames. Speed, turn and text go ahead of the map in the queue and wait for one half-strip at most. To tune it:

- The debug line shows how long the last frame took (`map 400ms`).
- `?stripms=2000` sets the shortest time between frames.
- The defaults are in `STRIP_TIMING` (`src/map/strip-throttle.ts`). Road brightness and width are in `ROAD_STYLES` (`src/map/strip.ts`).

**Glasses controls:** tap switches mph and km/h, long-press shows the debug line, double-tap exits.

### Mapbox token

1. Create a free account at https://account.mapbox.com and copy a **public** token (`pk.…`). Adding a URL restriction is a good idea.
2. Run `cp .env.example .env.local` and set `VITE_MAPBOX_TOKEN=pk.…`. The `.env.local` file is git-ignored, so never commit a real token.
3. Restart `npm run dev`, because Vite reads env files at startup. The token is built into the bundle, which is fine for a public `pk.` token in a personal app.

### Mapbox terms

Checked in December 2026 (Product Terms of October 20, 2026):

- Tiles may be cached on the device for up to 30 days, but not downloaded in bulk. Atlas keeps them in memory only.
- The phone page shows the required credits for Mapbox and OpenStreetMap.
- Section 1.2.2 asks for an additional license for applications "related to vehicle usage", even for non-production use. Check with Mapbox whether that covers your use in a car.

### Phase 0 probe

The hardware probe from Phase 0 still exists. To run it, open the app with `?probe=1` (add `&fake=1` in the simulator). It checks GPS gaps while the phone is locked and measures image frame timing. Run it on the glasses before relying on the HUD while the phone is locked. The steps are below.

## Code layout

```
src/
  main.ts       entry point: the app, or the probe with ?probe=1
  app.ts        connects GPS, trips, glasses and phone page
  config.ts     URL flags and the Mapbox token
  glasses/      what the glasses show: page layout, drawings, text, menu, input
  phone/        the page on the phone (Preact components)
  location/     GPS sources (real and simulated), distances, speed and heading
  nav/          routes, trip progress, places
  limit/        speed limits
  map/          map strip: tiles, geometry, zoom, drawing, when to send a frame
tests/          mirrors src/
```

## Run

```bash
npm install
npm test
npm run typecheck
```

Simulator (it has no GPS, so `?fake=1` simulates a walk):

```bash
npm run dev
npx evenhub-simulator "http://localhost:5173/?fake=1" --automation-port 9898
```

Other URL flags: `?fake=route&go=40.7850,-73.9680` drives a real route in New York, and `&detour=1` misses a turn on the way to test rerouting. `go` also takes an address. `?fake=drive` simulates driving at about 31 mph. `?fakelimit=25mph` or `?fakelimit=50` (km/h) forces a speed limit without a token, so `?fake=drive&fakelimit=25mph` shows the over-limit state. `?stripms=2000` sets the shortest time between map frames. `?probe=1` runs the Phase 0 probe. Keep the simulator window visible, because macOS pauses the app's timers when it is covered.

## Test on your glasses

1. Sign in at https://hub.evenrealities.com with your Even Realities account. That turns on developer mode.
2. Force-quit the Even Realities app on your iPhone and reopen it. The Even Hub tab should now show a developer section.
3. Start the server on your Mac with `npm run dev:lan`, then run `npm run qr` in a second terminal.
4. Put the iPhone on the same Wi-Fi as the Mac. In the Even app, open Even Hub → Scan QR. If it can't connect, allow Node in the macOS firewall or use the phone's hotspot.
5. Allow location access when you're asked.
6. **Lock test:** use `npm run qr:probe` instead of `npm run qr` so the probe opens. Walk or drive for about 10 minutes with the phone locked. Then long-press on the glasses. Gaps marked `bg` happened while the app was in the background.
7. Note the `frame …ms avg` figure. It is the time for one half of the map strip, so a full strip takes about twice that.
8. **Map strip:** open the app with `npm run qr`, long-press for the debug line, and check `map …ms`, how readable the greys are, and that speed and turns stay prompt while the map moves.

For the probe, report back with: the max gap, the gap log, the average frame time, and whether the heading figure (`hdg`) shows a number while you're moving.
