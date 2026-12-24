// Entry point. ?probe=1 runs the Phase 0 hardware probe (GPS gaps while
// locked, image frame timing); otherwise the Atlas HUD.

if (new URLSearchParams(location.search).has('probe')) {
  await import('./probe')
} else {
  const { startApp } = await import('./app')
  await startApp()
}
