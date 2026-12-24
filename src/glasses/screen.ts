// The glasses page: creates it, and re-sends only the parts that changed.

import { CreateStartUpPageContainer, RebuildPageContainer, type EvenAppBridge } from '@evenrealities/even_hub_sdk'
import { drawStrip, type StripFrame } from '../map/strip'
import { STRIP_TIMING, StripThrottle } from '../map/strip-throttle'
import { canvasToPng, sliceCanvas } from './canvas'
import { DisplayQueue } from './display-queue'
import { hudKey, type HudModel } from './hud'
import { CONTAINERS, STRIP_HALF_WIDTH, buildPage, drawHud, type Container } from './layout'
import type { MenuAction, MenuEntry } from './menu'
import { drawTurn, turnKey, type TurnModel } from './turn'

const MAX_TEXT_LENGTH = 1999
const CREATED = 0
/** Also what a WebView reload gets: the page already exists. */
const CREATE_INVALID = 1

const menuKeyOf = (menu: MenuEntry[]): string => menu.map(entry => entry.label).join('\n')
/** The SDK needs some content in a text container. */
const orBlank = (text: string): string => text || ' '

export interface ScreenText {
  road: string
  debug: string
}

export class GlassesScreen {
  private readonly display: DisplayQueue
  private readonly hudCanvas = document.createElement('canvas')
  private readonly turnCanvas = document.createElement('canvas')
  private readonly stripCanvas = document.createElement('canvas')
  private readonly stripThrottle: StripThrottle
  private readonly sentText = new Map<number, string>()
  private sentHud = ''
  private sentTurn = ''
  /** how long the last map frame took on the link */
  stripMs: number | null = null
  private menu: MenuEntry[] = []
  private menuKey = ''

  constructor(private readonly bridge: EvenAppBridge, minStripIntervalMs = STRIP_TIMING.minIntervalMs) {
    this.display = new DisplayQueue(bridge)
    this.stripThrottle = new StripThrottle({ ...STRIP_TIMING, minIntervalMs: minStripIntervalMs })
  }

  async create(menu: MenuEntry[], text: ScreenText): Promise<void> {
    this.menu = menu
    this.menuKey = menuKeyOf(menu)
    const page = buildPage(menu, orBlank(text.road), orBlank(text.debug))
    const result = await this.bridge.createStartUpPageContainer(new CreateStartUpPageContainer(page))
    if (result === CREATED) return
    if (result === CREATE_INVALID && (await this.bridge.rebuildPageContainer(new RebuildPageContainer(page)))) return
    console.error('createStartUpPageContainer failed:', result)
  }

  /** The action behind a menu item the user picked. */
  menuAction(itemId: number | undefined): MenuAction | undefined {
    return this.menu.find(entry => entry.id === itemId)?.action
  }

  /** `readText` is called again after the images are encoded, so the text is current. */
  async update(menu: MenuEntry[], hud: HudModel, turn: TurnModel, readText: () => ScreenText): Promise<void> {
    this.syncMenu(menu, readText())
    if (hudKey(hud) !== this.sentHud) {
      this.sentHud = hudKey(hud)
      drawHud(this.hudCanvas, hud)
      await this.sendImage(CONTAINERS.hud, this.hudCanvas)
    }
    if (turnKey(turn) !== this.sentTurn) {
      this.sentTurn = turnKey(turn)
      drawTurn(this.turnCanvas, turn)
      await this.sendImage(CONTAINERS.turn, this.turnCanvas)
    }
    const text = readText()
    this.sendText(CONTAINERS.road, text.road)
    this.sendText(CONTAINERS.debug, text.debug)
  }

  /**
   * Sends the map strip if it is due. It has background priority: speed, turn
   * and text wait for at most the one half that is already on its way.
   */
  async updateStrip(frame: StripFrame, now = Date.now()): Promise<void> {
    if (!this.stripThrottle.isDue(frame, now)) return
    this.stripThrottle.start(frame, now)
    let linkMs: number | null = null
    try {
      drawStrip(this.stripCanvas, frame)
      const [left, right] = await Promise.all([
        this.sendStripHalf(CONTAINERS.mapLeft, 0),
        this.sendStripHalf(CONTAINERS.mapRight, STRIP_HALF_WIDTH),
      ])
      if (left !== null && right !== null) this.stripMs = linkMs = left + right
    } catch (error) {
      console.error('map strip failed', error)
    } finally {
      this.stripThrottle.finish(linkMs)
    }
  }

  private async sendStripHalf(container: Container, x: number): Promise<number | null> {
    const png = await canvasToPng(sliceCanvas(this.stripCanvas, x, STRIP_HALF_WIDTH))
    return this.display.image(container.id, container.name, png, 'background')
  }

  /** The menu belongs to the page, so changing it means rebuilding the page. */
  private syncMenu(menu: MenuEntry[], text: ScreenText): void {
    const key = menuKeyOf(menu)
    if (key === this.menuKey) return
    this.menu = menu
    this.menuKey = key
    const road = orBlank(text.road)
    const debug = orBlank(text.debug)
    this.sentText.set(CONTAINERS.road.id, road)
    this.sentText.set(CONTAINERS.debug.id, debug)
    void this.display.run(async () => {
      if (await this.bridge.rebuildPageContainer(new RebuildPageContainer(buildPage(menu, road, debug)))) return
      console.error('rebuildPageContainer failed')
      this.menuKey = '' // try again on the next update
    })
    // A rebuilt page has empty images.
    this.sentHud = ''
    this.sentTurn = ''
    this.stripThrottle.invalidate()
  }

  /** Resolves once the image is queued, not once it is on the glasses. */
  private async sendImage(container: Container, canvas: HTMLCanvasElement): Promise<void> {
    void this.display.image(container.id, container.name, await canvasToPng(canvas))
  }

  private sendText(container: Container, text: string): void {
    const content = orBlank(text)
    if (this.sentText.get(container.id) === content) return
    this.sentText.set(container.id, content)
    void this.display.text(container.id, container.name, content.slice(0, MAX_TEXT_LENGTH))
  }
}
