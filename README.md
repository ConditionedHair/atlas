# Atlas

A personal navigation app for Even Realities G2 glasses, built on the Even Hub SDK with Mapbox data. It shows a small heading-up map, turn-by-turn directions, and your speed next to the speed limit. Live traffic alerts come next.

The full plan is at `~/.claude/plans/i-want-to-create-functional-marble-*.md`.

## Current state: Phase 3, speed, limits, turn-by-turn and map

![The glasses during a drive in Riga: the map on the left, the next turn at the top right, arrival time, speed limit and speed at the bottom right](docs/images/glasses-drive.jpg)

The middle stays empty, so the road is clear. Messages and the debug line appear there only when needed.

On the phone, you pick the destination and route, then follow the trip:

<p align="center">
  <img src="docs/images/phone-plan.png" width="30%" alt="Choosing between two car routes on the phone">
  <img src="docs/images/phone-drive.png" width="30%" alt="The phone during a drive, with the next turn, speed and arrival time">
  <img src="docs/images/phone-transit.png" width="30%" alt="Choosing a public transport journey to Manly Wharf on the phone">
</p>

<sub>The screens are from the simulator and a browser, with simulated GPS. The glasses display is laid over photos to show roughly how it looks when worn.</sub>

### Touch controls

<table>
  <tr>
    <td width="50%" valign="top"><img src="docs/images/touch-normal.jpg" alt="The usual view during a trip"><br><b>During a trip</b><br>Before touching anything.</td>
    <td width="50%" valign="top"><img src="docs/images/touch-tap.jpg" alt="The same view, with the minutes left above the speed"><br><b>Tap</b><br>During a trip, switches the line above the speed between arrival time, time left and distance left. Miles or kilometres are chosen in Settings on the phone.</td>
  </tr>
  <tr>
    <td width="50%" valign="top"><img src="docs/images/touch-long-press.jpg" alt="The debug line in the middle"><br><b>Long-press</b><br>Shows or hides the debug line: GPS, limit source, distance off the route and map timing.</td>
    <td width="50%" valign="top"><img src="docs/images/touch-menu.jpg" alt="The menu over the map"><br><b>Open the context menu</b><br>Switch route, save this spot or end the trip, which comes last. Without a trip, it lists your saved places.</td>
  </tr>
  <tr>
    <td width="50%" valign="top"><img src="docs/images/touch-menu-scroll.jpg" alt="The second menu item highlighted"><br><b>Scroll in the menu</b><br>Moves to the next item. The chosen one is brighter.</td>
    <td width="50%" valign="top"><img src="docs/images/touch-double-tap.jpg" alt="An empty display"><br><b>Double-tap</b><br>Asks to exit. Atlas keeps running until you confirm.</td>
  </tr>
</table>

### Trips

![The glasses just before a turn: the arrow on a bright tile](docs/images/glasses-near-turn.jpg)

![The glasses during a walk at the Eibsee: the route ahead on the map, the next turn and the walking speed](docs/images/glasses-walk.jpg)

- **Start from the phone:** search for an address or place (or type `lat, lon`), or tap Home, Office or a saved place. The map shows the routes; choose one, and car, bike, walking or transit, then press **Go**. The glasses start at the same moment.
- **Home and Office:** the first tap asks for the address. The pencil changes it later; so does press and hold, or Settings. Saving closes the sheet and shows the address that was found.
- **More map:** drag the handle on top of the sheet down, or tap it, to shrink the sheet to its first row.
- **Stops:** **Add stop** works before and during a trip, up to 10 places. The arrows reorder them. The glasses show "Stop 1 of 2" at each one and carry on to the next. "Skip stop" is in the glasses menu.
- **Search:** suggestions come while you type (3 letters or more, after a 0.3 s pause), and include your saved places. Each one is a Mapbox request.
- **Undo:** ending a trip or removing a place can be undone for 7 seconds.
- **Map:** it follows you on every screen frame, and turns with you during a trip. Drag it to look around; the arrow button at the top right brings it back.
- **Start from the glasses:** open the context menu and pick a saved place. The menu shows up to 9, with Home and Office first.
- **During a trip:** the top right shows the next turn, its distance and the street to turn onto. The arrival time is above the speed, and a tap changes it to the time or distance left. The phone also shows time and distance left. The menu can end the trip or switch to another route.
- **Close to a turn:** about 10 seconds before it, and at least 30 m, the arrow gets bigger on a bright tile. It stays that way if you stop. `now` appears 2 seconds before the turn, and at least 15 m.
- **Two quick turns:** a small `then` arrow shows the second one when it follows within 150 m by car, 80 m by bike or 40 m on foot. These numbers are in `src/nav/approach.ts`. They are starting values and still need tuning on real trips.
- **Off route:** after 3 fixes in a row more than 35 m from the route (or driving the wrong way along it), the app asks for a new route.
- **Offline:** the current route keeps working. Failed requests are retried after 5 s, then less often, up to once a minute.
- **Saved places:** in Settings on the phone, give a name and an address, or tap **Use current location**. Mapbox allows search results for temporary use only, so an address is stored as you typed it and looked up again for each trip. Use the full address, including the city.

### Public transport (Greater Sydney and NSW)

Trains, metro, buses, light rail and ferries, with data from Transport for NSW (TfNSW).

![The glasses on a Sydney train: 3 stops left, get off at Circular Quay](docs/images/glasses-transit.jpg)

- **Plan:** choose **Transit** on the phone. It lists up to 4 journeys leaving now, with lines, platforms, stops and times, and suggests the one that arrives first. A saved place started from the glasses takes that one.
- **On the glasses:** walking directions to the stop, then the line and the minutes left, then the stops left and where to get off, then the next ride. `Next stop` means get off there.
- **`sched`:** the time only comes from the timetable. A live time turns into `sched` after 3 minutes without news.
- **In a tunnel** there is no GPS, so Atlas goes by the times. If it gets the moment wrong, use **Next step** or **Previous step** in the glasses menu or on the phone.
- **Trouble:** `Missed it?`, `Missed your stop` and `Change at risk` offer **New options**. Atlas never switches by itself.
- **Without a connection** a running trip goes on with its last times.
- **Not included:** other regions, stops on the way, leaving later, fares, service alerts, school buses, and on-demand buses that need booking.
- The distances and times that decide when you are waiting, on board or off are in `FOLLOWING` (`src/transit/follower.ts`). They are starting values and still need tuning on real trips.
- Cancelled services are recognised by TfNSW's status text. None came up while building this, so that part is untested on real data.

**Setting it up.** TfNSW's replies can't be read by a web page directly, so a small relay (`relay/`) passes them on and keeps the key.

1. Create an account at https://opendata.transport.nsw.gov.au and an API key with the Trip Planner APIs.
2. Run `cp relay/.env.example relay/.env.local` and fill in `TFNSW_API_KEY`. `npm run check:transit` then tries real trips between public places and shows what is live.
3. Deploy the `relay` folder as its own Vercel project, with `TFNSW_API_KEY` and `ATLAS_CODE` (any long random text) as environment variables.
4. Put its address and the same code in the app's `.env.local` as `VITE_TRANSIT_URL` and `VITE_TRANSIT_CODE`, and add the address to the `whitelist` in `app.json`.

Your position and destination go to the relay and on to TfNSW. The relay doesn't store or log them. The code is part of the app bundle, so it only keeps strangers out; the TfNSW key never leaves the relay. TfNSW allows 60,000 requests a day by default; a trip uses one or two a minute.

### Speed and limit

- **Speed:** from GPS. If the phone gives no speed or heading, both are worked out from recent fixes.
- **Limit:** the small ring next to the speed. `NL` means no limit, and no ring means unknown. More than 2 over the limit, the ring and the speed box get heavier.
- **Where the limit comes from:** the route on a car trip. Otherwise it comes from Mapbox Map Matching, at most every 10 s, or sooner after 100 m.
- **No trip running:** the top right shows the current street. On the phone map, the arrow on your position shows the heading.

### Map

- **What it shows:** nearby roads, the route ahead as the brightest line, and you as an arrow. The map turns so that your heading points up.
- **No heading yet:** north is up, and you are a dot with `N ↑` in the corner. The first movement sets the heading, and it stays put when you stop.
- **Direction:** the way you are moving, not the way you look: the SDK gives apps the glasses' tilt but no compass. However you travel, the arrow points along the route, or without one along the nearest road (`src/map/road-heading.ts`), and on foot also along paths. Away from those, or going against the route, it is the measured direction. On foot that is measured from your movement, not from the heading the phone reports.
- **Between GPS fixes:** fixes come about once a second, so the map works out your movement in between (`src/map/predict.ts`). On a route it follows the route line, which turns it gradually through corners. If you miss a turn, it may start turning for a second or two before the next fixes correct it.
- **Zoom:** three steps by speed (walking, city, fast road). It zooms out at once, and back in after 45 s of slower speed, so a red light doesn't change it.
- **Tiles:** Mapbox Streets vector tiles, only those in or right next to view. They are kept in memory, 32 at most. A tile is about 1.9 km wide, so an hour on a fast road takes a few hundred at most, and 200,000 a month are free.
- **Offline or token trouble:** roads already loaded and the route stay. If there is nothing to draw, the map says why. Failed requests are retried after 5 s, then less often, up to every 2 minutes.

**Refresh rate.** The map is one 144×144 image. The SDK allows at most 288×144 per image, and two images arrive one after the other, which tears the map when it turns. A frame is sent when the picture has changed, at most every 0.2 s, and the map uses at most 80% of the link's time. Speed, turn and text go ahead of it in the queue. To tune it:

- The debug line shows how long the last frame took (`map 120ms`).
- `?mapms=1000` sets the shortest time between frames.
- The defaults are in `MAP_TIMING` (`src/map/frame-throttle.ts`). Road brightness and width are in `ROAD_STYLES` (`src/map/map-image.ts`).

### Mapbox token

1. Create a free account at https://account.mapbox.com and copy a **public** token (`pk.…`). Adding a URL restriction is a good idea.
2. Run `cp .env.example .env.local` and set `VITE_MAPBOX_TOKEN=pk.…`. The `.env.local` file is git-ignored, so never commit a real token.
3. Restart `npm run dev`, because Vite reads env files at startup. The token is built into the bundle, which is fine for a public `pk.` token in a personal app.

### Mapbox terms

Checked in December 2026 (Product Terms of October 20, 2026):

- Tiles may be cached on the device for up to 30 days, but not downloaded in bulk. Atlas keeps them in memory only.
- The phone page shows the required credits for Mapbox and OpenStreetMap.
- Section 1.2.2 asks for an additional license for applications "related to vehicle usage", even for non-production use. Check with Mapbox whether that covers your use in a car.

### Exiting

After a double-tap, Atlas stops when the glasses report the exit. The simulator doesn't report it, so from 30 seconds after the double-tap Atlas also checks every 10 seconds, for 5 minutes, whether its page still exists. It stops once the page has been gone for 30 seconds while the glasses are connected (`src/glasses/exit-check.ts`). A lost connection doesn't count. This still needs checking on real glasses.

### Phase 0 probe

The hardware probe from Phase 0 still exists. To run it, open the app with `?probe=1` (add `&fake=1` in the simulator). It checks GPS gaps while the phone is locked and measures image frame timing. Run it on the glasses before relying on the HUD while the phone is locked. The steps are below.

## Code layout

```
src/
  main.ts       entry point: the app, or the probe with ?probe=1
  app.ts        connects GPS, trips, glasses and phone page
  config.ts     URL flags and the Mapbox token
  glasses/      what the glasses show: page layout, drawings, text, menu, input
  phone/        the page on the phone: map, bottom sheet (Preact, Mapbox GL)
  location/     GPS sources (real and simulated), distances, speed and heading
  nav/          routes, stops, trip progress, the previewed trip, places
  transit/      public transport: journeys, live times, following a trip
  limit/        speed limits
  map/          the map: tiles, geometry, movement between fixes, zoom, drawing, when to send a frame
relay/          passes public transport requests on to TfNSW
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

Other URL flags: `?fake=route&go=40.7850,-73.9680` drives a real route in New York, and `&detour=1` misses a turn on the way to test rerouting. `go` also takes an address, and `&from=40.7128,-74.0060` starts the simulated drive somewhere else. `?fake=drive` simulates driving at about 31 mph. `?fake=transit&go=-33.92,151.207` runs a made-up 9-minute public transport trip with a change and a tunnel, without a key or relay. `?fakelimit=25mph` or `?fakelimit=50` (km/h) forces a speed limit without a token, so `?fake=drive&fakelimit=25mph` shows the over-limit state. `?mapms=1000` sets the shortest time between map frames. `?probe=1` runs the Phase 0 probe. Keep the simulator window visible, because macOS pauses the app's timers when it is covered.

## Test on your glasses

1. Sign in at https://hub.evenrealities.com with your Even Realities account. That turns on developer mode.
2. Force-quit the Even Realities app on your iPhone and reopen it. The Even Hub tab should now show a developer section.
3. Start the server on your Mac with `npm run dev:lan`, then run `npm run qr` in a second terminal.
4. Put the iPhone on the same Wi-Fi as the Mac. In the Even app, open Even Hub → Scan QR. If it can't connect, allow Node in the macOS firewall or use the phone's hotspot.
5. Allow location access when you're asked.
6. **Lock test:** use `npm run qr:probe` instead of `npm run qr` so the probe opens. Walk or drive for about 10 minutes with the phone locked. Then long-press on the glasses. Gaps marked `bg` happened while the app was in the background.
7. Note the `frame …ms avg` figure. That is for a 288×144 image. The map is half that size, so it should be faster.
8. **Map:** open the app with `npm run qr`, long-press for the debug line, and check `map …ms`, how readable the greys are, and that speed and turns stay prompt while the map moves.

For the probe, report back with: the max gap, the gap log, the average frame time, and whether the heading figure (`hdg`) shows a number while you're moving.
