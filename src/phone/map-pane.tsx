import { useEffect, useRef, useState } from 'preact/hooks'
import type { MapView } from './map-view'
import type { MapModel } from './types'

interface MapPaneProps {
  model: MapModel
  follow: boolean
  /** height of the sheet over the map */
  bottomInset: number
  onMove: () => void
}

const NO_MAP = "The map didn't load. Search and directions still work."

export function MapPane({ model, follow, bottomInset, onMove }: MapPaneProps) {
  const container = useRef<HTMLDivElement>(null)
  const view = useRef<MapView | null>(null)
  const [failed, setFailed] = useState(false)
  /** bumped to build the map again */
  const [attempt, setAttempt] = useState(0)
  const latest = useRef({ model, follow, bottomInset, onMove })
  latest.current = { model, follow, bottomInset, onMove }
  const { token } = model

  const draw = () => {
    const { model, follow, bottomInset } = latest.current
    view.current?.update(model, follow, bottomInset)
  }

  useEffect(() => {
    if (!token) return
    let closed = false
    const open = async () => {
      try {
        const { MapView } = await import('./map-view')
        if (closed || !container.current) return
        view.current = new MapView(container.current, token, latest.current.model.position, {
          onMove: () => latest.current.onMove(),
          onFail: () => setFailed(true),
        })
        view.current.onLoad(() => {
          setFailed(false)
          draw()
        })
      } catch (error) {
        console.warn('map', error)
        if (!closed) setFailed(true)
      }
    }
    void open()
    return () => {
      closed = true
      view.current?.destroy()
      view.current = null
    }
  }, [token, attempt])

  useEffect(() => {
    if (!failed) return
    const retry = () => {
      setFailed(false)
      setAttempt(count => count + 1)
    }
    window.addEventListener('online', retry)
    return () => window.removeEventListener('online', retry)
  }, [failed])

  useEffect(draw)

  return (
    <div class="map-pane">
      <div class="map" ref={container} />
      {!token && <p class="map-message">No Mapbox token, so there is no map or search.</p>}
      {token && failed && <p class="map-message">{NO_MAP}</p>}
    </div>
  )
}
