const TIMING = {
	firstCheckMs: 30_000,
	intervalMs: 10_000,
	goneMs: 30_000,
	watchMs: 300_000,
	answerMs: 8_000
}

export type PageState = 'open' | 'gone' | 'unreachable'

async function answered(question: () => Promise<boolean>): Promise<boolean> {
	let timer: ReturnType<typeof setTimeout> | undefined
	const timeout = new Promise<boolean>((resolve) => {
		timer = setTimeout(() => resolve(false), TIMING.answerMs)
	})
	try {
		return await Promise.race([question(), timeout])
	} catch {
		return false
	} finally {
		clearTimeout(timer)
	}
}

export async function pageState(
	isOpen: () => Promise<boolean>,
	isConnected: () => Promise<boolean>
): Promise<PageState> {
	if (await answered(isOpen)) return 'open'
	return (await answered(isConnected)) ? 'gone' : 'unreachable'
}

interface ExitRequest {
	readonly at: number
	nextCheckAt: number
	goneSince: number | null
}

export class ExitCheck {
	private pending: ExitRequest | null = null
	private checking = false

	constructor(
		private readonly probe: () => Promise<PageState>,
		private readonly onClosed: () => void
	) {}

	request(now = Date.now()): void {
		this.pending = {
			at: now,
			nextCheckAt: now + TIMING.firstCheckMs,
			goneSince: null
		}
	}

	async tick(now = Date.now()): Promise<void> {
		const request = this.pending
		if (!request || this.checking || now < request.nextCheckAt) return
		this.checking = true
		request.nextCheckAt = now + TIMING.intervalMs
		try {
			const state = await this.probe()
			if (request === this.pending) this.judge(request, state, now)
		} finally {
			this.checking = false
		}
	}

	private judge(request: ExitRequest, state: PageState, now: number): void {
		if (state !== 'gone') {
			request.goneSince = null
			if (now - request.at >= TIMING.watchMs) this.pending = null
			return
		}
		request.goneSince ??= now
		if (now - request.goneSince < TIMING.goneMs) return
		this.pending = null
		this.onClosed()
	}
}
