if (new URLSearchParams(location.search).has('probe')) {
	await import('./probe')
} else {
	const { startApp } = await import('./app')
	await startApp()
}
