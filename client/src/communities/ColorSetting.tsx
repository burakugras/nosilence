// SPDX-License-Identifier: AGPL-3.0-only
import { useState } from 'react'
import { setCommunityColor } from '../api/communities'
import { FormMessage } from '../components/Field'
import { CommunityMark } from '../ui/CommunityMark'
import { COMMUNITY_COLORS, communityColor, type CommunityColor } from '../ui/colors'

const COLOR_NAMES: Record<CommunityColor, string> = {
  blossom: 'Blossom',
  lilac: 'Lilac',
  mint: 'Mint',
  sun: 'Sun',
  sky: 'Sky',
  rose: 'Rose',
  sage: 'Sage',
  peach: 'Peach',
}

/**
 * The owner picks the community's colour (ADR 0072): its mark, lobby and
 * room table, for every member. Until then the one its id picked is chosen.
 */
export function ColorSetting({ id, color }: { id: string; color?: string | null }) {
  const shown = communityColor(id, color)
  const [pending, setPending] = useState<CommunityColor>()
  const [error, setError] = useState<string>()
  // A new value from the server (this change, or another device's) wins.
  const [seen, setSeen] = useState(shown)
  if (seen !== shown) {
    setSeen(shown)
    setPending(undefined)
  }
  const value = pending ?? shown

  async function change(next: CommunityColor) {
    setPending(next)
    setError(undefined)
    try {
      await setCommunityColor(id, next)
    } catch {
      setPending(undefined)
      setError('Could not change it. Try again.')
    }
  }

  return (
    <fieldset className="stack-form look-form community-color-setting">
      <legend className="section-title">Colour</legend>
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
            {COLOR_NAMES[name]}
          </label>
        ))}
      </div>
      <p className="muted">
        Its mark, lobby, channel list and voice room tables, for every member.
      </p>
      <FormMessage text={error} reserve={false} />
    </fieldset>
  )
}
