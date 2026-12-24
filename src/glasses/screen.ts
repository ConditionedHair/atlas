// The glasses page: creates it, and re-sends only the parts that changed.

import { CreateStartUpPageContainer, RebuildPageContainer, type EvenAppBridge } from '@evenrealities/even_hub_sdk'
import { drawMap, type MapFrame } from '../map/map-image'
import { MAP_TIMING, FrameThrottle } from '../map/frame-throttle'
import { canvasToPng } from './canvas'
import { DisplayQueue } from './display-queue'
import { hudKey, type HudModel } from './hud'
import { CONTAINERS, buildPage, drawHud, type Container } from './layout'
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
  message: string
  debug: string
}

export class GlassesScreen {
  private readonly display: DisplayQueue
  private readonly hudCanvas = document.createElement('canvas')
  private readonly turnCanvas = document.createElement('canvas')
  private readonly mapCanvas = document.createElement('canvas')
  private readonly mapThrottle: FrameThrottle
  private readonly sentText = new Map<number, string>()
  private sentHud = ''
  private sentTurn = ''
  /** how long the last map frame took on the link */
  mapMs: number | null = null
  private menu: MenuEntry[] = []
  private menuKey = ''

  constructor(private readonly bridge: EvenAppBridge, minMapIntervalMs = MAP_TIMING.minIntervalMs) {
    this.display = new DisplayQueue(bridge)
    this.mapThrottle = new FrameThrottle({ ...MAP_TIMING, minIntervalMs: minMapIntervalMs })
  }

  async create(menu: MenuEntry[], text: ScreenText): Promise<void> {
    this.menu = menu
    this.menuKey = menuKeyOf(menu)
    const page = buildPage(menu, orBlank(text.message), orBlank(text.debug))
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
    this.sendText(CONTAINERS.message, text.message)
    this.sendText(CONTAINERS.debug, text.debug)
  }

  /**
   * Sends the map if it is due. It has background priority: speed, turn and
   * text wait for at most the one map image that is already on its way.
   */
  async updateMap(frame: MapFrame, now = Date.now()): Promise<void> {
    if (!this.mapThrottle.isDue(frame, now)) return
    this.mapThrottle.start(frame, now)
    let linkMs: number | null = null
    try {
      drawMap(this.mapCanvas, frame)
      const { id, name } = CONTAINERS.map
      linkMs = await this.display.image(id, name, await canvasToPng(this.mapCanvas), 'background')
      if (linkMs !== null) this.mapMs = linkMs
    } catch (error) {
      console.error('map failed', error)
    } finally {
      this.mapThrottle.finish(linkMs)
    }
  }

  /** The menu belongs to the page, so changing it means rebuilding the page. */
  private syncMenu(menu: MenuEntry[], text: ScreenText): void {
    const key = menuKeyOf(menu)
    // Kept even if the labels are the same: Home may have a new address.
    this.menu = menu
    if (key === this.menuKey) return
    this.menuKey = key
    const message = orBlank(text.message)
    const debug = orBlank(text.debug)
    this.sentText.set(CONTAINERS.message.id, message)
    this.sentText.set(CONTAINERS.debug.id, debug)
    void this.display.run(async () => {
      if (await this.bridge.rebuildPageContainer(new RebuildPageContainer(buildPage(menu, message, debug)))) return
      console.error('rebuildPageContainer failed')
      this.menuKey = '' // try again on the next update
    })
    // A rebuilt page has empty images.
    this.sentHud = ''
    this.sentTurn = ''
    this.mapThrottle.invalidate()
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
