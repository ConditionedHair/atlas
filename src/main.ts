// Entry point. ?probe=1 runs the Phase 0 hardware probe (GPS gaps while
// locked, image frame timing); otherwise the Atlas HUD.
const params = new URLSearchParams(location.search)
if (params.has('probe')) await import('./probe')
else await import('./app')
