import type { Profile, Step } from './directions'

const NEAR = { seconds: 10, minMetres: 30 }
const NOW = { seconds: 2, minMetres: 15 }
const FOLLOWING_METRES: Record<Profile, number> = {
	'driving-traffic': 150,
	cycling: 80,
	walking: 40
}

export class TurnApproach {
	private nearStep: Step | null = null

	isNear(step: Step | null, toNext: number, speed: number): boolean {
		if (!step) return false
		if (toNext <= Math.max(NEAR.minMetres, speed * NEAR.seconds))
			this.nearStep = step
		return this.nearStep === step
	}
}

export const isNow = (toNext: number, speed: number): boolean =>
	toNext < Math.max(NOW.minMetres, speed * NOW.seconds)

export function closeFollowing(
	next: Step | null,
	afterNext: Step | null,
	profile: Profile
): Step | null {
	if (!next || !afterNext || next.type === 'arrive') return null
	return afterNext.at - next.at <= FOLLOWING_METRES[profile]
		? afterNext
		: null
}
