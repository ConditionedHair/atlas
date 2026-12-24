// Where GPS updates come from: the phone, or a simulated source.

import { AppLocationAccuracy, type AppLocation, type EvenAppBridge } from '@evenrealities/even_hub_sdk'

export type LocationListener = (location: AppLocation) => void

export interface LocationSource {
  /** False when the phone refused, e.g. because the permission is missing. */
  start(): Promise<boolean>
  stop(): Promise<void>
}

const UPDATE_OPTIONS = { accuracy: AppLocationAccuracy.High, intervalMs: 1000, distanceFilter: 0 }

export class PhoneLocationSource implements LocationSource {
  private stopped = false

  constructor(private readonly bridge: EvenAppBridge, private readonly onLocation: LocationListener) {}

  async start(): Promise<boolean> {
    this.bridge.onAppLocationChanged(this.onLocation)
    const accepted = await this.bridge.startAppLocationUpdates(UPDATE_OPTIONS)
    // The stream may need a restart after the phone was locked or the app was in the background.
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden && !this.stopped) void this.bridge.startAppLocationUpdates(UPDATE_OPTIONS)
    })
    return accepted
  }

  async stop(): Promise<void> {
    this.stopped = true
    await this.bridge.stopAppLocationUpdates().catch(() => {})
  }
}

/** Adapts a simulated source, which starts at once and returns its stop function. */
export class FakeLocationSource implements LocationSource {
  private stopFake: (() => void) | null = null

  constructor(private readonly startFake: () => () => void) {}

  async start(): Promise<boolean> {
    this.stopFake = this.startFake()
    return true
  }

  async stop(): Promise<void> {
    this.stopFake?.()
  }
}
