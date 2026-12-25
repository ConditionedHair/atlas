# Phone polish and direction: design

**Why:** the phone page should feel like a native map app: nothing hidden, nothing choppy, no dead ends.

## Behaviour (approved)

- **Search** sits above the keyboard, suggestions between the two. Suggestions come while typing (300 ms pause, 3 letters or more) and include matching saved places.
- **Position:** dot and camera move on every screen frame, using the same between-fix prediction as the glasses. The glasses keep their own frame rate.
- **Direction:** direction of travel, held when stopped. In a vehicle it follows the route, or without one the nearest road within 25 m that runs within 40° of the travel direction.
- **Home/Office:** Save closes the sheet and shows "Home saved: address" with **Change**. Errors keep it open. A visible edit button; press and hold still works.
- **Sheets are a stack:** closing one returns to the one it was opened from.
- **Undo** after removing a place and after ending a trip.
- **Adding a place:** saving the current location is its own button; a blank address is an error.
- **Look:** floating translucent glass, bright edges, springy presses. Solid when the phone asks for reduced transparency.

## Non-goals

- True glasses direction: the SDK (0.0.16) only reports tilt. No compass or yaw.
- Phone compass: the Even app on iPhone refuses it, and it would show the phone's direction.

## Approaches

1. **Preact and CSS glass (chosen).** 2. React with a liquid-glass library: its refraction needs SVG backdrop filters, which iPhone web views don't support, so it would look the same. 3. A native app: can't talk to the glasses through Even Hub.

**Changed later the same day:** the glass is no longer CSS. The map draws it itself, as its top layer (`src/phone/lens.ts`): clear and lightly blurred, with a thick rounded rim that mirrors the map and catches light from above, after a picture Bryan chose. The reason given against bending in option 2 was too strong: iPhones can't bend the page, but the map can. The Liqui library was tried in between and dropped: it doesn't bend on iPhones and can't draw this rim.

**Replaced on 2026-12-25:** the look is now described in `2026-12-25-apple-design-design.md`.

## Constraints

- Mapbox results are for temporary use: saved places keep the typed text.
- Everything in the 2026-12-25 phone map design still holds.
