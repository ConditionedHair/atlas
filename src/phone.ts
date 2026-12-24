// The phone page: live readout, destination search, saved places.
// Text from Mapbox and from storage goes in through textContent, never HTML.

import type { Profile } from './nav/directions'
import type { Destination } from './nav/navigator'
import type { Place, SearchResult } from './nav/places'

export interface PhoneView {
  speed: string; unit: string; limit: string; over: boolean
  nav: string; road: string; debug: string; active: boolean
}

export interface PhoneActions {
  toggleUnits(): void
  setProfile(p: Profile): void
  search(q: string): Promise<SearchResult[]>
  go(d: Destination): void
  goPlace(p: Place): Promise<void>
  end(): void
  /** empty `where` = current location; resolves to a message for the user */
  addPlace(name: string, where: string): Promise<string>
  removePlace(p: Place): void
}

const CSS = `
  main{margin:0 auto;padding:24px 20px 48px;max-width:640px;width:100%;box-sizing:border-box}
  h2{font-size:15px;margin:24px 0 8px} .dim{color:#a5a5a5;font-size:13px}
  input,select,button{font:inherit;font-size:16px;padding:10px 12px;border-radius:8px;border:1px solid #555;background:#333;color:inherit;min-height:44px;box-sizing:border-box}
  form,.row{display:flex;gap:8px;margin:8px 0;align-items:center;flex-wrap:wrap} form input{flex:1 1 160px;min-width:0}
  .row .t{flex:1;min-width:0} .big{font-size:56px;font-weight:700}`

export function mountPhone(root: HTMLElement, act: PhoneActions) {
  root.style.display = 'block'
  root.innerHTML = `<style>${CSS}</style><main>
    <div><span id="spd" class="big">--</span> <span id="unit"></span> · limit <b id="lim">--</b></div>
    <p id="nav" style="font-size:18px;margin:8px 0;white-space:pre-line"></p>
    <p id="road" style="margin:8px 0"></p>
    <button id="end" hidden>End route</button>
    <h2>Where to?</h2>
    <form id="find"><input id="q" aria-label="Destination" placeholder="Address, place or lat, lon" autocomplete="off"><button>Search</button></form>
    <div class="row"><label for="mode">Travel by</label><select id="mode">
      <option value="driving-traffic">Car</option><option value="cycling">Bike</option><option value="walking">Walking</option></select></div>
    <p id="msg" class="dim" role="status"></p><div id="results"></div>
    <h2>Saved places</h2><div id="places"></div>
    <form id="add"><input id="pn" aria-label="Place name" placeholder="Name, e.g. Home"><input id="pw" aria-label="Place address" placeholder="Address (blank = here)" autocomplete="off"><button>Save</button></form>
    <p id="pmsg" class="dim" role="status"></p>
    <button id="units">Switch units</button>
    <p id="dbg" class="dim"></p>
    <p class="dim">Glasses: tap switches units, long-press shows the debug line, double-tap exits. The context menu starts and ends trips.</p>
  </main>`
  const $ = <T extends HTMLElement>(id: string) => root.querySelector<T>(`#${id}`)!
  const el = <K extends keyof HTMLElementTagNameMap>(tag: K, text = '', cls = '') => {
    const e = document.createElement(tag)
    e.textContent = text
    e.className = cls
    return e
  }
  const button = (text: string, label: string, fn: () => void) => {
    const b = el('button', text)
    b.type = 'button'
    b.setAttribute('aria-label', label)
    b.addEventListener('click', fn)
    return b
  }
  const row = (title: string, sub: string, ...btns: HTMLElement[]) => {
    const r = el('div', '', 'row')
    const t = el('div', title, 't')
    t.append(el('div', sub, 'dim'))
    r.append(t, ...btns)
    return r
  }
  const say = (id: string, e: unknown) => ($(id).textContent = e instanceof Error ? e.message : String(e))

  $('units').addEventListener('click', act.toggleUnits)
  $('end').addEventListener('click', act.end)
  const mode = $<HTMLSelectElement>('mode')
  mode.addEventListener('change', () => act.setProfile(mode.value as Profile))

  let searchNo = 0
  $('find').addEventListener('submit', async ev => {
    ev.preventDefault()
    const q = $<HTMLInputElement>('q').value.trim()
    if (!q) return
    const no = ++searchNo
    say('msg', 'Searching…')
    $('results').replaceChildren()
    try {
      const found = await act.search(q)
      if (no !== searchNo) return
      say('msg', found.length ? '' : 'Nothing found.')
      $('results').replaceChildren(...found.map(d => row(d.name, d.address, button('Go', `Go to ${d.name}`, () => {
        $('results').replaceChildren()
        act.go(d)
      }))))
    } catch (e) {
      if (no === searchNo) say('msg', e)
    }
  })
  $('add').addEventListener('submit', async ev => {
    ev.preventDefault()
    const n = $<HTMLInputElement>('pn')
    const w = $<HTMLInputElement>('pw')
    if (!n.value.trim()) return void say('pmsg', 'Give the place a name.')
    try {
      say('pmsg', await act.addPlace(n.value, w.value))
      n.value = w.value = ''
    } catch (e) {
      say('pmsg', e)
    }
  })

  return {
    render(v: PhoneView) {
      $('spd').textContent = v.speed
      $('spd').style.color = v.over ? '#ff6b6b' : ''
      $('unit').textContent = v.unit
      $('lim').textContent = v.limit
      $('nav').textContent = v.nav
      $('road').textContent = v.road
      $('dbg').textContent = v.debug
      $('end').hidden = !v.active
    },
    setProfile(p: Profile) { mode.value = p },
    setPlaces(places: Place[]) {
      $('places').replaceChildren(...(places.length ? places.map(p => row(
        p.name,
        p.query ?? `${p.at!.lat.toFixed(5)}, ${p.at!.lon.toFixed(5)}`,
        button('Go', `Go to ${p.name}`, () => void act.goPlace(p)),
        button('Remove', `Remove ${p.name}`, () => act.removePlace(p)),
      )) : [el('p', 'None yet. Save one below and it shows up in the glasses menu.', 'dim')]))
    },
  }
}
