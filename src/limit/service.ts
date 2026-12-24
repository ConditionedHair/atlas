// Keeps the current road's speed limit up to date from Map Matching.
// Throttled: at most every ~10 s (and only if we moved), or sooner after a
// 100 m move. Errors back off; a rejected token disables the service.

import { haversine } from '../location'
import { UNKNOWN, buildMatchUrl, limitFromMatching, type SpeedLimit, type TracePoint } from './maxspeed'

export type LimitStatus = 'no-token' | 'idle' | 'ok' | 'no-match' | 'offline' | 'error' | 'auth'

export interface ThrottleState {
  lastQueryAt: number | null
  lastQueryPos: { lat: number; lon: number } | null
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

export function shouldQuery(s: ThrottleState, now: number, pos: { lat: number; lon: number }): boolean {
  if (now < s.retryAt) return false
  if (s.lastQueryAt === null || !s.lastQueryPos) return true
  const since = now - s.lastQueryAt
  const moved = haversine(s.lastQueryPos.lat, s.lastQueryPos.lon, pos.lat, pos.lon)
  if (moved >= THROTTLE.jumpMetres && since >= THROTTLE.minGapMs) return true
  return since >= THROTTLE.intervalMs && moved >= THROTTLE.minMoveMetres
}

/** Pick up to `max` recent trace points, spaced out so the match has some shape. */
export function pickTrace(history: TracePoint[], now: number, max = 12, minSpacing = 5, maxAgeMs = 60_000): TracePoint[] {
  const out: TracePoint[] = []
  for (let i = history.length - 1; i >= 0 && out.length < max; i--) {
    const p = history[i]
    if (now - p.t > maxAgeMs) break
    const prev = out[out.length - 1]
    if (!prev) { out.push(p); continue }
    // timestamps go to whole seconds and must ascend
    if (Math.floor(prev.t / 1000) === Math.floor(p.t / 1000)) continue
    if (haversine(prev.lat, prev.lon, p.lat, p.lon) >= minSpacing) out.push(p)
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
  private fetchedAt: { lat: number; lon: number } | null = null

  constructor(
    private readonly token: string | undefined,
    private readonly fetchFn: typeof fetch = (...a) => fetch(...a),
    /** a limit fetched further away than this (m) is dropped. Not time-based:
     *  waiting at a long light must not blank the limit. */
    private readonly staleMetres = 400,
  ) {
    this.snap = { limit: UNKNOWN, road: null, status: token ? 'idle' : 'no-token', at: null }
  }

  get snapshot(): LimitSnapshot { return this.snap }

  /** Feed every fix; resolves when a query (if one started) finishes. */
  async onFix(p: TracePoint, now = Date.now()): Promise<void> {
    this.trace.push(p)
    if (this.trace.length > 120) this.trace = this.trace.slice(-60)
    this.expire(p)
    if (!this.token || this.snap.status === 'auth' || this.inFlight) return
    const pts = pickTrace(this.trace, now)
    if (pts.length < 2 || !shouldQuery(this.throttle, now, p)) return
    this.throttle.lastQueryAt = now
    this.throttle.lastQueryPos = { lat: p.lat, lon: p.lon }
    this.inFlight = true
    try {
      await this.query(pts, now)
    } finally {
      this.inFlight = false
    }
  }

  private async query(pts: TracePoint[], now: number) {
    const last = pts[pts.length - 1]
    let res: Response
    try {
      res = await this.fetchFn(buildMatchUrl(pts, this.token!))
    } catch {
      return this.fail('offline', now)
    }
    if (res.status === 401 || res.status === 403) {
      this.snap = { ...this.snap, limit: UNKNOWN, status: 'auth' }
      console.warn('Mapbox rejected the token (HTTP %d); speed limits are off.', res.status)
      return
    }
    let json: unknown = null
    try { json = await res.json() } catch { /* not JSON */ }
    if (!res.ok) return this.fail('error', now)
    this.failures = 0
    const m = limitFromMatching(json)
    if (!m) {
      this.snap = { limit: UNKNOWN, road: null, status: 'no-match', at: now }
      return
    }
    this.fetchedAt = { lat: last.lat, lon: last.lon }
    this.snap = { limit: m.limit, road: m.road, status: 'ok', at: now }
  }

  private fail(status: LimitStatus, now: number) {
    this.failures++
    this.throttle.retryAt = now + Math.min(120_000, 5_000 * 2 ** (this.failures - 1))
    this.snap = { ...this.snap, status }
  }

  /** Forget a limit once we have moved well away from where it was fetched. */
  private expire(p: TracePoint) {
    if (this.snap.limit.kind === 'unknown' || !this.fetchedAt) return
    if (haversine(this.fetchedAt.lat, this.fetchedAt.lon, p.lat, p.lon) > this.staleMetres) {
      this.snap = { ...this.snap, limit: UNKNOWN, road: null }
    }
  }
}
