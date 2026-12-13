// SPDX-License-Identifier: AGPL-3.0-only
import { useTranslation } from 'react-i18next'
import { useState } from 'react'
import { ApiError } from '../api/http'
import { FormMessage } from '../components/Field'

/**
 * Runs a card's action. The card closes afterwards, unless the action returns
 * a line to show or `keepOpenWith` is given.
 */
export function useCardActions(onClose: () => void) {
  const { t } = useTranslation()
  const [error, setError] = useState<string>()
  const [done, setDone] = useState<string>()
  async function act(action: () => Promise<unknown>, keepOpenWith?: string) {
    setError(undefined)
    try {
      const result = await action()
      const line = typeof result === 'string' ? result : keepOpenWith
      if (line === undefined) onClose()
      else if (line) setDone(line)
    } catch (e) {
      setError(e instanceof ApiError ? e.message : t('social.somethingWentWrong'))
    }
  }
  const messages = (
    <>
      {done && (
        <p className="form-info" role="status">
          {done}
        </p>
      )}
      <FormMessage reserve={false} text={error} />
    </>
  )
  return { act, messages }
}
