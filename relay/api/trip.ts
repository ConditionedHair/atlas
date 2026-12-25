// The Vercel function: POST /api/trip.

import { handleTrip } from '../lib/trip.js'

declare const process: { env: Record<string, string | undefined> }

const handle = (request: Request): Promise<Response> =>
	handleTrip(request, process.env)

export { handle as OPTIONS, handle as POST }
