// SPDX-License-Identifier: AGPL-3.0-only
import { useRef, useState } from 'react'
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
  // The choice stays until the server has it; after that a new value from the
  // server (another device's) shows.
  const [seen, setSeen] = useState(shown)
  if (seen !== shown) {
    setSeen(shown)
    if (shown === pending) setPending(undefined)
  }
  const value = pending ?? shown

  // One change at a time, the last choice last: quick clicks cannot land in
  // the wrong order and leave an earlier colour (ADR 0081).
  const saving = useRef(false)
  const latest = useRef<CommunityColor>(undefined)
  async function change(next: CommunityColor) {
    setPending(next)
    setError(undefined)
    latest.current = next
    if (saving.current) return
    saving.current = true
    try {
      let sent: CommunityColor
      do {
        sent = latest.current
        await setCommunityColor(id, sent)
      } while (latest.current !== sent)
    } catch {
      setPending(undefined)
      setError('Could not change it. Try again.')
    } finally {
      saving.current = false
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
