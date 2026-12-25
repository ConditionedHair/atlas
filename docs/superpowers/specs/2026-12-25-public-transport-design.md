# Public transport: design

**Status:** approved by the user on 25 December 2026. Items marked _(call)_ are the builder's choices, not things the user asked for.

**Why:** take a train, metro, bus, light rail or ferry in Greater Sydney with the phone put away. The glasses say where to walk, what to board, when to get off and where to change. (The reason is our reading; the user has not confirmed it.)

## Goals

- **Transit** sits beside car, bike and walk. The phone lists journeys; one is chosen, previewed and started with **Go**.
- The phone and the glasses follow the same trip: walk, wait, ride, change, arrive.
- Live times where Transport for NSW (TfNSW) has them. Scheduled times are marked as such.
- It keeps working in tunnels and without a connection, from the times it already has.
- Car, bike and walking trips behave as before.

## Non-goals

- Places outside NSW, tickets, fares, leaving later, arriving by a set time, more than one destination, service alert texts, on-demand buses that need booking, school buses.

## Anti-goals

- Switching to another journey without asking.
- Showing a guess as if it were live.
- Anything in the middle of the glasses display.

## Approaches

**Where the data comes from**

1. **TfNSW Trip Planner through a small relay (picked by the user).** Official source, with estimated times where available, platforms, stop lists and paths. Needs a free key and a relay, because its replies lacked the CORS header a web page needs.
2. Transitous, called directly. No key or relay, but on 25 December 2026 none of 70 sampled Sydney Trains departures had a live time or platform. It also requires open-source apps.
3. HERE, called directly. Live delays for Sydney could not be confirmed.

**How it fits in the code** _(call)_

1. **A separate transit trip beside `Navigator` (chosen).** `Navigator` keeps handling road and path routes. The transit trip uses one for its walking parts.
2. Teach `Navigator` and `Route` about rides. Its rule "3 fixes off the line means reroute" is wrong in a tunnel, and every car trip would carry the extra cases.

## What the user sees

### Phone

```
 Car   Bike   Walk  [Transit]
┌──────────────────────────────────┐
│ 10:42 → 11:15           33 min   │
│ walk 5 · T1 · walk 3    live     │
├──────────────────────────────────┤
│ 10:47 → 11:24           37 min   │
│ walk 2 · 423 · T1 · walk 3       │
└──────────────────────────────────┘
                              [ Go ]
```

- Up to 4 journeys leaving from now. The one arriving first is selected.
- The chosen journey opens into its parts: line, direction, stop, platform or stand, times, number of stops.
- The map draws rides as a solid line and walks as a dotted one.
- During the trip the banner says the same as the glasses. The sheet shows arrival time, time left and the parts still ahead, and has buttons to step forward or back.
- **Add stop** is hidden for Transit. If a plan already has stops, Transit is disabled with "Transit goes to one place at a time".
- The page credits Transport for NSW.

### Glasses

All of this uses the top-right panel, plus the existing message box under it.

| Moment            | Panel                                   | Message                     |
| ----------------- | --------------------------------------- | --------------------------- |
| Walking to a stop | turn arrow, distance, street (as today) | `T1 10:42`                  |
| Waiting           | `T1  4 min`                             | `Penrith` / `Platform 18`   |
| Riding            | `5 stops`                               | `Get off at` / `Parramatta` |
| Last stretch      | `Next stop`                             | `Get off at` / `Parramatta` |
| Changing          | `423  6 min`                            | `Stand A`                   |
| Arrived           | as today                                | as today                    |

- The arrival time stays above the speed. The speed limit is hidden from waiting until the end of the ride, and no limit lookups are made then.
- Scheduled times say `sched`. Without a live update for 3 minutes, a live time also turns into `sched`. _(call)_
- Menu during a trip: End route, Next step, Previous step, New options. After New options it lists up to 3 journeys. The two step items are the way out when Atlas gets the moment wrong.
- Starting a saved place from the glasses while Transit is selected takes the journey that arrives first.

## Following the trip

Checked every second, not only when a GPS fix arrives. The distances and times below are starting values _(call)_, to be tuned on real trips.

- **Walking to waiting:** within 60 m of the stop. Also when GPS is lost for 30 s after coming within 150 m, as when entering a station.
- **Waiting to riding:** moving along the ride's line at vehicle speed and 150 m past the stop. Without GPS: once the departure time has passed.
- **Missed departure:** GPS is good, still at the stop 2 minutes after departure. Say `Missed it?` and offer New options.
- **Stops left:** counted from the position when GPS is good, otherwise from the times.
- **Riding to the next part:** at the stop and slow, or past it. Without GPS: the arrival time has passed; the panel keeps saying to get off until GPS returns or the user steps on.
- **Riding past the stop:** say `Missed your stop` and offer New options.
- **A change that no longer works:** the expected arrival plus the walk is later than the next departure, or that service is cancelled. Say `Change at risk` and offer New options.
- **Walks:** outdoor walks over 100 m use Mapbox walking directions, with turns and rerouting. Shorter ones and walks within a station only show the next line and platform.
- **Without GPS** the map keeps the last known position; it does not invent one.

## Data

### Relay

- One function in `relay/`, deployed as its own Vercel project, so the app itself is not published. _(call)_
- `POST /api/trip` with an origin (coordinates or a stop ID), a destination and an optional time. POST keeps locations out of URL logs. It builds the TfNSW request itself and passes nothing else on.
- It rejects places outside NSW and calls without the app's access code. That code ships inside the app, so it only deters strangers; the TfNSW key stays on the relay.
- It converts times to Sydney time for TfNSW, does not store or log locations, and answers with TfNSW's status when that fails.

### App

- `VITE_TRANSIT_URL` and `VITE_TRANSIT_CODE` in `.env.local`. Without them, Transit says it isn't set up and everything else works.
- The relay's address joins the `app.json` whitelist.
- **Refresh:** once a minute while a transit trip runs, one request from the current ride's first stop at its planned departure. Rides are matched by TfNSW's trip ID, otherwise by line, stop and planned time. A ride that isn't found keeps its last times.
- That is about 60 requests an hour. The default TfNSW limit is 60,000 a day.
- **Errors:** offline, relay down, key rejected, no journey and outside NSW each get their own short text. A running trip carries on from its last times.

## Building it

1. **Check first, before any screens:** with the user's key, request real train, metro, bus, light rail and ferry trips. Confirm live times, platforms, trip IDs, cancellations, how on-demand buses are marked, and that a ride already under way can still be refreshed. **If live train times or platforms are missing, stop and go back to the user.** If only the refresh fails, use TfNSW's departures and live feeds through the same relay and update this document.
2. Relay, then reading journeys, then following them, then the phone, then the glasses.
3. New code: `src/transit/` for requests, journeys and following; `src/glasses/transit-panel.ts`. The travel mode becomes the three Mapbox profiles or `transit`, and is stored like today.
4. Tests in `tests/` use recorded replies without personal places. They cover every transition above, GPS loss, delays, a missed departure, cancellation, going offline and the relay's checks. Existing tests keep passing.
5. `?fake=transit` simulates a trip with a GPS gap in the middle, for the simulator.
6. The README covers the key, the relay, the controls and the limits. `npm test` and `npm run build` pass.

## Found in the live check (25 December 2026)

- Trains, metro, buses, light rail and ferries all returned platforms or stands, trip IDs and stop lists, and rides under way could be refreshed.
- A time is live only when the ride's status is `MONITORED`. Other rides carry an "estimate" that just copies the timetable.
- Stops without any time are passed without stopping and are not counted.
- There is no walking part between two rides; the time for the change is on the first ride.
- On-demand buses are product class 10. No cancelled service came up, so its marking is unconfirmed.

## Needed from the user

- A TfNSW Open Data account and key, which they create and enter themselves.
- A yes before the relay is put online.
- A real trip with the phone locked. Simulated trips can't show how GPS and timers behave in a tunnel.
