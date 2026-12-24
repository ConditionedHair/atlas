import { describe, expect, it, vi } from 'vitest'
import { TripPlanner } from '../../src/nav/planner'
import { okResponse, stopResponse } from './fixtures'

const home = { lat: 1, lon: 1, name: 'Home' }
const from = { lat: 0, lon: 0 }
const reply = (body: unknown) => ({ ok: true, status: 200, json: async () => body }) as unknown as Response
const make = (fetchFn: () => Promise<Response>, token: string | undefined = 'pk.x') =>
  new TripPlanner(token, () => {}, vi.fn(fetchFn) as unknown as typeof fetch)

describe('TripPlanner', () => {
  it('loads routes and switches between them', async () => {
    const planner = make(async () => reply(okResponse))
    await planner.set([home], from, 'walking')
    expect([planner.state, planner.routes.length]).toEqual(['ready', 2])
    planner.choose(1)
    expect(planner.route?.duration).toBe(300)
  })
  it('says why there is no route', async () => {
    const offline = make(async () => { throw new TypeError('x') })
    await offline.set([home], from, 'walking')
    expect([offline.state, offline.error]).toEqual(['failed', "You're offline."])
    const noFix = make(async () => reply(okResponse))
    await noFix.set([home], null, 'walking')
    expect(noFix.state).toBe('waiting')
  })
  it('ignores a slow reply once the plan changed', async () => {
    const waiting: ((r: Response) => void)[] = []
    const planner = make(() => new Promise(resolve => waiting.push(resolve)))
    const slow = planner.set([home], from, 'walking')
    const fast = planner.set([home, home], from, 'walking')
    waiting[1](reply(stopResponse))
    await fast
    waiting[0](reply(okResponse))
    await slow
    expect(planner.routes).toHaveLength(1)
    planner.clear()
    expect([planner.state, planner.points]).toEqual(['idle', []])
  })
})
