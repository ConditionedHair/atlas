# Transport icons: design

**Status:** approved by the user on 25 December 2026. Items marked _(call)_ are the builder's choices.

**Why:** see at a glance what each part of a trip is, on the phone's map and in the trip timeline. (The reason is our reading.)

## Goals

- **Timeline:** a round icon starts each step, joined by a line in the ride's colour, dotted for walks. Walks and changes get a grey walking figure.
- **Map:** the same icon, with the line name, where each ride of the chosen journey is boarded. Other journeys get none. During a trip the whole journey keeps its icons.
- Sydney's own mode colours (picked by the user): orange train, teal metro, red light rail, blue bus, purple coach, green ferry.
- Shapes differ too, so colour is never the only clue. Screen readers hear the vehicle type.
- **Glasses** (added later at the user's request): the same drawing, in one colour, before the panel's text while waiting and riding. Not while walking, when the turn arrow is there, or at "Get off".

## Non-goals

- The list of journeys to choose from, and the colour of the route line, which stays green.

## Approaches

1. **One set of SVG icons in `icons.tsx`, used by both (chosen).** Matches the existing icons and works in the page and in map markers.
2. Emoji: quicker, but they vary by phone and clash with the app.
3. Mapbox's map icons: they wouldn't cover the timeline.

## Left to the builder

- Exact drawings and sizes, and shades that keep the icon readable on its colour. _(call)_
