# Phone map: design

**Why:** set up a trip in seconds on the phone, then put it away and follow the glasses.

## Goals

- Full-screen dark map that follows the user. Dragging stops following; a recenter button resumes it.
- Bottom sheet with search, Home, Office and saved places. An unset Home or Office asks for an address on first tap; press and hold changes it.
- Choosing a place previews the route, time and distance with car/bike/walk. **Go** starts the trip on phone and glasses together.
- During a trip: next turn on top; the sheet shrinks to arrival time, **Add stop** and **End**.
- Stops can be added, reordered and removed before and during a trip. The glasses show "Stop 1 of 2" on arrival, then continue.
- Glasses menu: Home and Office first; "Skip stop" when stops remain.
- Units and the debug line sit behind a small settings button.

## Non-goals

- Google Maps import (dropped by the user).
- A map on the glasses (Phase 3). "In sync" means the same trip, stops, next turn and position.

## Constraints

- Mapbox search results are for temporary use: Home and Office store typed text or the user's own coordinates, like other saved places.
- Every network origin must be in the `app.json` whitelist.
- Without a token or connection the page must still be usable and say what is wrong.
- Existing saved places must keep loading.

## Approaches

1. **Mapbox GL JS (chosen):** smooth vector map, same token and provider as routing. Costs a larger bundle.
2. Leaflet with raster tiles: smaller, but no rotation and blurrier.
3. Own canvas renderer: could be shared with Phase 3, but far more work for a worse phone map.

The user approved the behaviour; the choice of map library is the builder's call.
