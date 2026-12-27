// SPDX-License-Identifier: AGPL-3.0-only
import { useTranslation } from 'react-i18next'
import { useState } from 'react'
import { ApiError } from '../api/http'
import type { PinTarget } from '../api/sidebarPins'
import { Icon } from '../ui/Icon'
import { toast } from '../ui/toasts'
import { isPinned, pinPlace, unpinPlace, usePins } from './pinsStore'

/** Pins a channel or conversation to the top of the sidebar, or takes it off (ADR 0161). */
export function PinButton({
  type,
  id,
  onDone,
}: {
  type: PinTarget
  id: string
  onDone: () => void
}) {
  const { t } = useTranslation()
  usePins()
  const pinned = isPinned(type, id)
  const [busy, setBusy] = useState(false)
  async function change() {
    setBusy(true)
    try {
      await (pinned ? unpinPlace(type, id) : pinPlace(type, id))
      onDone()
    } catch (e) {
      toast(e instanceof ApiError ? e.message : t('sidebarPins.couldNotChange'), 'error')
      setBusy(false)
    }
  }
  return (
    <button
      type="button"
      className="secondary pin-place"
      disabled={busy}
      onClick={() => void change()}
    >
      <Icon name="pin" />
      {pinned ? t('sidebarPins.unpin') : t('sidebarPins.pin')}
    </button>
  )
}
