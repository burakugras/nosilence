// SPDX-License-Identifier: AGPL-3.0-only
import { useCallback } from 'react'
import { conversationOf, channelOf, useCall } from './call'
import { addStreamSlot } from './screenShare'

/**
 * Where what is on the call's stage shows large (ADR 0103): under the header
 * of the call's own page, so the header stays on top and the chat below.
 * `place`: the channel or conversation this page is of. On every other page
 * it is a small window (ADR 0163).
 */
export function StreamSlot({ place }: { place: string }) {
  const call = useCall()
  const here = (channelOf(call)?.id ?? conversationOf(call)) === place
  const ref = useCallback((el: HTMLDivElement | null) => (el ? addStreamSlot(el) : undefined), [])
  return here ? <div className="stream-slot" ref={ref} /> : null
}
