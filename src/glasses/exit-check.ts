const WAIT_MS = 30_000
const FAILURES_NEEDED = 3

export class ExitCheck {
	private requestedAt: number | null = null
	private failures = 0

	request(now = Date.now()): void {
		this.requestedAt = now
		this.failures = 0
	}

	isDue(now = Date.now()): boolean {
		return this.requestedAt !== null && now - this.requestedAt >= WAIT_MS
	}

	hasClosed(pageOpen: boolean): boolean {
		if (pageOpen) {
			this.requestedAt = null
			return false
		}
		this.failures++
		return this.failures >= FAILURES_NEEDED
	}
}
