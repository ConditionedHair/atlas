# Apple design on the phone: design

**Why:** the glass looked like embossed plastic and the page didn't look like an iPhone app.

## Look (approved)

- **Glass** only on what floats: sheet, banner, speed, map buttons, toast. No bevel, no dark rim: a hairline of light, soft blur, a dark tint, slight bending at the edge. Nothing inside the sheet is glass; it uses Apple's dark fills.
- **Sheet** like Apple Maps: a grabber that collapses it to its first row, a capsule search field, Home and Office as round icons with labels below.
- **Lists and settings:** iOS grouped lists with inset separators, standard segmented control.
- **Type and colour:** Apple's text sizes and dark system colours, no text shadows. Blue for actions and the position, green for Go and the route, red for End and Remove.
- **Icons:** our own, in the weight and shape of SF Symbols (Apple's licence keeps the originals out of web apps).
- Always dark, to match the night map.

## Non-goals

- Any change to search, stops, undo, trips or the glasses.

## Approaches

1. **Retune the glass the map draws (chosen, `src/phone/lens.ts`).** The only way to bend the map on iPhones.
2. liquid-glass-react 1.1.1: tested on the iOS 27.2 simulator on 2026-12-25. It runs on `preact/compat`, but Safari only shows its blur, in all of standard, prominent and shader mode; the bending is Chrome only.
