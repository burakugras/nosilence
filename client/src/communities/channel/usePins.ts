// SPDX-License-Identifier: AGPL-3.0-only
import { useEffect, useState } from 'react'
import type { Message } from '../../api/messages'
import type { MessageApi } from './messageApi'

/** The pinned messages (ADR 0023), asked for again after each change. */
export function usePins(
  api: MessageApi,
  channelId: string,
  generation: number,
  backOnline: number,
) {
  const [pins, setPins] = useState<Message[] | 'error'>()
  const [pinsVersion, setPinsVersion] = useState(0)
  const [changed] = useState(() => () => setPinsVersion((v) => v + 1))
  useEffect(() => {
    let active = true
    api
      .pins(channelId)
      .then((ms) => active && setPins(ms))
      .catch(() => active && setPins('error'))
    return () => {
      active = false
    }
  }, [api, channelId, generation, backOnline, pinsVersion])
  return { pins, changed }
}
