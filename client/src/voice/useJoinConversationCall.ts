// SPDX-License-Identifier: AGPL-3.0-only
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ApiError } from '../api/http'
import { joinConversationCall } from './joinConversationCall'

/** Starts or joins the conversation's call; the error is kept to show. */
export function useJoinConversationCall(
  conversationId: string,
  title: string,
  onError?: (message: string) => void,
) {
  const { t } = useTranslation()
  const [joining, setJoining] = useState(false)
  const [message, setMessage] = useState<string>()
  async function join() {
    setJoining(true)
    setMessage(undefined)
    try {
      await joinConversationCall(conversationId, title)
    } catch (error) {
      const text = error instanceof ApiError ? error.message : t('voice.couldNotStartCall')
      if (onError) onError(text)
      else setMessage(text)
    } finally {
      setJoining(false)
    }
  }
  return { joining, message, join }
}
