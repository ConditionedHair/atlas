// Keeps the current road's speed limit up to date from Map Matching.
// Throttled: at most every ~10 s (and only if we moved), or sooner after a
// 100 m move. Errors back off; a rejected token disables the service.

import { haversine, type LatLon } from '../location/geo'
import { UNKNOWN_LIMIT, buildMatchUrl, limitFromMatching, type SpeedLimit, type TracePoint } from './maxspeed'

export type LimitStatus = 'no-token' | 'idle' | 'ok' | 'no-match' | 'offline' | 'error' | 'auth'

export interface ThrottleState {
  lastQueryAt: number | null
  lastQueryPos: LatLon | null
  /** no query before this time (backoff) */
  retryAt: number
}

export const THROTTLE = {
  intervalMs: 10_000,
  /** a query sooner than the interval after this much movement */
  jumpMetres: 100,
  /** but never more often than this */
  minGapMs: 3_000,
  /** below this movement there is no point re-asking every interval */
  minMoveMetres: 20,
}

export function shouldQuery(state: ThrottleState, now: number, pos: LatLon): boolean {
  if (now < state.retryAt) return false
  if (state.lastQueryAt === null || !state.lastQueryPos) return true
  const since = now - state.lastQueryAt
  const moved = haversine(state.lastQueryPos, pos)
  if (moved >= THROTTLE.jumpMetres && since >= THROTTLE.minGapMs) return true
  return since >= THROTTLE.intervalMs && moved >= THROTTLE.minMoveMetres
}

/** Pick up to `max` recent trace points, spaced out so the match has some shape. */
export function pickTrace(history: TracePoint[], now: number, max = 12, minSpacing = 5, maxAgeMs = 60_000): TracePoint[] {
  const out: TracePoint[] = []
  for (let i = history.length - 1; i >= 0 && out.length < max; i--) {
    const p = history[i]
    if (now - p.t > maxAgeMs) break
    const prev = out.at(-1)
    if (!prev) {
      out.push(p)
      continue
    }
    // timestamps go to whole seconds and must ascend
    if (Math.floor(prev.t / 1000) === Math.floor(p.t / 1000)) continue
    if (haversine(prev, p) >= minSpacing) out.push(p)
  }
  return out.reverse()
}

export interface LimitSnapshot {
  limit: SpeedLimit
  road: string | null
  status: LimitStatus
  /** when the limit was last fetched (ms), or null */
  at: number | null
}

export class SpeedLimitService {
  private trace: TracePoint[] = []
  private throttle: ThrottleState = { lastQueryAt: null, lastQueryPos: null, retryAt: 0 }
  private inFlight = false
  private failures = 0
  private snap: LimitSnapshot
  private fetchedAt: LatLon | null = null

  constructor(
    private readonly token: string | undefined,
    private readonly fetchFn: typeof fetch = (...args) => fetch(...args),
    /** a limit fetched further away than this (m) is dropped. Not time-based:
     *  waiting at a long light must not blank the limit. */
    private readonly staleMetres = 400,
  ) {
    this.snap = { limit: UNKNOWN_LIMIT, road: null, status: token ? 'idle' : 'no-token', at: null }
  }

  get snapshot(): LimitSnapshot {
    return this.snap
  }

  /** Feed every fix; resolves when a query (if one started) finishes. */
  async onFix(p: TracePoint, now = Date.now()): Promise<void> {
    this.trace.push(p)
    if (this.trace.length > 120) this.trace = this.trace.slice(-60)
    this.expire(p)
    if (!this.token || this.snap.status === 'auth' || this.inFlight) return
    const points = pickTrace(this.trace, now)
    if (points.length < 2 || !shouldQuery(this.throttle, now, p)) return
    this.throttle.lastQueryAt = now
    this.throttle.lastQueryPos = { lat: p.lat, lon: p.lon }
    this.inFlight = true
    try {
      await this.query(points, this.token, now)
    } finally {
      this.inFlight = false
    }
  }

  private async query(points: TracePoint[], token: string, now: number): Promise<void> {
    let res: Response
    try {
      res = await this.fetchFn(buildMatchUrl(points, token))
    } catch {
      return this.fail('offline', now)
    }
    if (res.status === 401 || res.status === 403) {
      this.snap = { ...this.snap, limit: UNKNOWN_LIMIT, status: 'auth' }
      console.warn('Mapbox rejected the token (HTTP %d); speed limits are off.', res.status)
      return
    }
    if (!res.ok) return this.fail('error', now)
    const json: unknown = await res.json().catch(() => null)
    this.failures = 0
    const match = limitFromMatching(json)
    if (!match) {
      this.snap = { limit: UNKNOWN_LIMIT, road: null, status: 'no-match', at: now }
      return
    }
    this.fetchedAt = points.at(-1) ?? null
    this.snap = { ...match, status: 'ok', at: now }
  }

  private fail(status: LimitStatus, now: number): void {
    this.failures++
    this.throttle.retryAt = now + Math.min(120_000, 5_000 * 2 ** (this.failures - 1))
    this.snap = { ...this.snap, status }
  }

  /** Forget a limit once we have moved well away from where it was fetched. */
  private expire(p: TracePoint): void {
    if (this.snap.limit.kind === 'unknown' || !this.fetchedAt) return
    if (haversine(this.fetchedAt, p) > this.staleMetres) {
      this.snap = { ...this.snap, limit: UNKNOWN_LIMIT, road: null }
    }
  }
}
