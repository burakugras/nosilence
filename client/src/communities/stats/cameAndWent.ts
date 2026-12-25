// SPDX-License-Identifier: AGPL-3.0-only
import { t } from '../../i18n'

/** Who came and went in a month: a part that is nought is left out (ADR 0141). */
export function cameAndWent(joined: number, left: number) {
  if (joined && left) return t('stats.joinedAndLeft', { joined, left })
  if (joined) return t('stats.joinedOnly', { joined })
  if (left) return t('stats.leftOnly', { left })
  return t('stats.nobodyCameOrWent')
}
