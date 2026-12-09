// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The shortcuts that work anywhere in the app (ADR 0054): the help, mute and
 * deafen, and moving between communities. Moving between channels is the open
 * community's (`useChannelShortcuts`).
 */
import { useEffect } from 'react'
import { communitiesNow } from '../communities/communityList'
import { navigate } from '../router'
import { toggleDeafen, toggleMute } from '../voice/callState'
import { toggleShortcuts } from './helpStore'
import { KEYS, modalOpen, pressed } from './keys'
import { stepThrough } from './navigation'

/** The community a path is in, if any. */
const communityOf = (path: string) => /^\/c\/([0-9a-f-]{36})/.exec(path)?.[1]

export function useAppShortcuts(path: string) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.isComposing) return
      const act = (run: () => void) => {
        e.preventDefault()
        run()
      }
      if (pressed(e, KEYS.help)) return act(toggleShortcuts)
      if (pressed(e, KEYS.mute)) return act(toggleMute)
      if (pressed(e, KEYS.deafen)) return act(toggleDeafen)
      const step = pressed(e, KEYS.nextCommunity) ? 1 : pressed(e, KEYS.previousCommunity) ? -1 : 0
      if (step && !modalOpen()) {
        const ids = (communitiesNow() ?? []).map((c) => c.id)
        const next = stepThrough(ids, communityOf(path), step)
        act(() => {
          if (next) navigate(`/c/${next}`)
        })
      }
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [path])
}
