// SPDX-License-Identifier: AGPL-3.0-only
import { useTranslation } from 'react-i18next'
import { setCommunityColor } from '../api/communities'
import { FormMessage } from '../components/Field'
import { CommunityMark } from '../ui/CommunityMark'
import { COMMUNITY_COLORS, communityColor, type CommunityColor } from '../ui/colors'
import { useLiveChoice } from '../ui/useLiveChoice'

/**
 * The owner picks the community's colour (ADR 0072): its mark, lobby and
 * room table, for every member. Until then the one its id picked is chosen.
 */
export function ColorSetting({ id, color }: { id: string; color?: string | null }) {
  const { t } = useTranslation()
  const shown = communityColor(id, color)
  const { value, change, failed } = useLiveChoice(shown, (next) => setCommunityColor(id, next))

  return (
    <fieldset className="stack-form look-form community-color-setting">
      <legend className="setting-heading">{t('communities.colour')}</legend>
      <div className="tone-cards community-colors">
        {(Object.keys(COMMUNITY_COLORS) as CommunityColor[]).map((name) => (
          <label
            key={name}
            className={value === name ? 'level-card tone-card on' : 'level-card tone-card'}
          >
            <input
              type="radio"
              name="community-color"
              value={name}
              checked={value === name}
              onChange={() => void change(name)}
            />
            <CommunityMark id={id} color={name} />
            {t(`communities.color_${name}`)}
          </label>
        ))}
      </div>
      <p className="muted">{t('communities.itsMarkLobbyChannelList')}</p>
      <FormMessage
        text={failed ? t('communities.couldNotChangeItTry') : undefined}
        reserve={false}
      />
    </fieldset>
  )
}
