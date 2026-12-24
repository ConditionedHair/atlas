import type { SubmitEventHandler } from 'preact'
import { useEffect, useRef, useState } from 'preact/hooks'
import { ROLE_NAMES, type Place, type PlaceRole } from '../nav/places'
import { SheetHeader } from './sheet-header'
import { messageOf, type PhoneActions } from './types'

interface RoleSheetProps {
  role: PlaceRole
  place: Place | undefined
  actions: PhoneActions
  /** gets the address that was found, or '' for the current location */
  onSaved: (address: string) => void
  onClose: () => void
}

/** Sets or changes Home or Office. */
export function RoleSheet({ role, place, actions, onSaved, onClose }: RoleSheetProps) {
  const [address, setAddress] = useState(place?.query ?? '')
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)

  /** closed while saving: there is nothing left to close */
  const open = useRef(true)
  useEffect(() => () => { open.current = false }, [])

  const save = async (where: string): Promise<void> => {
    setBusy(true)
    setMessage('Checking…')
    try {
      const address = await actions.setRolePlace(role, where)
      if (open.current) onSaved(address)
    } catch (error) {
      setMessage(messageOf(error))
      setBusy(false)
    }
  }
  const onSubmit: SubmitEventHandler<HTMLFormElement> = event => {
    event.preventDefault()
    if (address.trim()) void save(address)
    else setMessage('Type an address, or use your current location.')
  }

  return (
    <form onSubmit={onSubmit}>
      <SheetHeader title={`${ROLE_NAMES[role]} address`} closeLabel="Close" onClose={onClose} />
      <div class="group">
        <input
          class="field"
          aria-label="Address"
          placeholder="Street, number and city"
          autocomplete="street-address"
          enterkeyhint="done"
          value={address}
          onInput={event => setAddress(event.currentTarget.value)}
        />
      </div>
      {message && <p class="note" role="status">{message}</p>}
      <div class="buttons">
        <button type="button" class="secondary" disabled={busy} onClick={() => void save('')}>Use current location</button>
        <button class="primary" disabled={busy}>Save</button>
      </div>
    </form>
  )
}
