// SPDX-License-Identifier: AGPL-3.0-only
import { useCallback } from 'react'
import { useTranslation } from 'react-i18next'
import { Icon } from '../ui/Icon'
import { conversationOf, channelOf, useCall } from './call'
import { addStreamSlot, useStagePlace } from './screenShare'
import { bringStageIn } from './stageOut'

/**
 * Where what is on the call's stage shows large (ADR 0103): under the header
 * of the call's own page, so the header stays on top and the chat below.
 * `place`: the channel or conversation this page is of. On every other page
 * it is a small window (ADR 0163). While it is outside the app (ADR 0166) a
 * line here says so, with the way back.
 */
export function StreamSlot({ place }: { place: string }) {
  const call = useCall()
  const here = (channelOf(call)?.id ?? conversationOf(call)) === place
  const ref = useCallback((el: HTMLDivElement | null) => (el ? addStreamSlot(el) : undefined), [])
  const { t } = useTranslation()
  const outside = useStagePlace() === 'outside'
  if (!here) return null
  return (
    <>
      <div className="stream-slot" ref={ref} />
      {outside && (
        <p className="stage-away">
          <Icon name="popOut" />
          <span>{t('voice.shownOutside')}</span>
          <button type="button" className="secondary" onClick={() => bringStageIn()}>
            {t('voice.bringBackShort')}
          </button>
        </p>
      )}
    </>
  )
}
