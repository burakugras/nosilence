// SPDX-License-Identifier: AGPL-3.0-only
import { useTranslation } from 'react-i18next'
import type { OnlineMember } from '../gateway/types'
import { Icon } from '../ui/Icon'

/** How many watch a stream, and who (ADR 0026). */
export function Viewers({ viewers }: { viewers: OnlineMember[] }) {
  const { t } = useTranslation()
  const names = viewers.map((v) => v.display_name).join(', ')
  return (
    <span
      className="viewers"
      title={viewers.length ? t('voice.watching', { names }) : t('voice.noOneIsWatchingYet')}
    >
      <Icon name="eye" />
      <span aria-hidden="true">{viewers.length}</span>
      <span className="visually-hidden">
        {viewers.length ? `${viewers.length} watching: ${names}` : t('voice.noOneIsWatchingYet')}
      </span>
    </span>
  )
}
