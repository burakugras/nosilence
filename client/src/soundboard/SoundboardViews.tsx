// SPDX-License-Identifier: AGPL-3.0-only
import { useEffect, useState } from 'react'
import { Icon } from '../ui/Icon'
import { Popover } from '../ui/Popover'
import { updateSoundSettings, useSoundSettings } from '../sounds/sounds'
import { useCommunitySounds } from './communitySounds'
import { EFFECTS } from './effects'
import { playSound, useSoundboard } from './soundboard'

/** Whether the time `at` (ms) has passed; re-renders when it does. */
function useAfter(at: number) {
  const [passed, setPassed] = useState(0)
  useEffect(() => {
    const timer = setTimeout(() => setPassed(at), Math.max(0, at - Date.now()) + 20)
    return () => clearTimeout(timer)
  }, [at])
  return passed >= at
}

/**
 * The sound effects button in the voice panel (ADR 0052), and its grid.
 * Hidden when the community turned effects off.
 */
export function SoundboardButton() {
  const board = useSoundboard()
  const [anchor, setAnchor] = useState<HTMLElement | null>(null)
  if (!board.attached || !board.allowed) return null
  return (
    <>
      <button
        type="button"
        className="media-button sound-button"
        aria-haspopup="dialog"
        aria-expanded={!!anchor}
        aria-label="Sound effects"
        title="Sound effects"
        onClick={(e) => setAnchor(anchor ? null : e.currentTarget)}
      >
        <Icon name="music" />
      </button>
      {anchor && (
        <Popover
          anchor={anchor}
          side="above"
          label="Sound effects"
          className="soundboard"
          onClose={() => setAnchor(null)}
        >
          <SoundGrid />
        </Popover>
      )}
    </>
  )
}

function SoundGrid() {
  const board = useSoundboard()
  const ready = useAfter(board.readyAt)
  const settings = useSoundSettings()
  const own = useCommunitySounds(board.attached?.communityId).list
  return (
    <>
      <div className="soundboard-head">
        <span>Sound effects</span>
        <label className="soundboard-hear">
          <input
            type="checkbox"
            checked={settings.effects}
            onChange={(e) => updateSoundSettings({ effects: e.target.checked })}
          />
          Hear them
        </label>
      </div>
      <div className="soundboard-grid" role="group" aria-label="Play for everyone in the call">
        {EFFECTS.map((e) => (
          <SoundTile
            key={e.id}
            emoji={e.emoji}
            name={e.name}
            ready={ready}
            onPlay={() => void playSound(e.id)}
          />
        ))}
      </div>
      {own.length > 0 && (
        <>
          <p className="soundboard-section">This community</p>
          <div className="soundboard-grid" role="group" aria-label="This community's sounds">
            {own.map((s) => (
              <SoundTile
                key={s.id}
                emoji={s.emoji}
                name={s.name}
                ready={ready}
                onPlay={() => void playSound(s)}
              />
            ))}
          </div>
        </>
      )}
      <p className="soundboard-foot muted" role="status">
        {ready ? 'Everyone in the call hears it.' : 'A moment before the next one…'}
      </p>
    </>
  )
}

function SoundTile({
  emoji,
  name,
  ready,
  onPlay,
}: {
  emoji: string
  name: string
  ready: boolean
  onPlay: () => void
}) {
  return (
    <button type="button" className="sound-tile" disabled={!ready} onClick={onPlay}>
      <span className="sound-emoji" aria-hidden="true">
        {emoji}
      </span>
      <span className="sound-name">{name}</span>
    </button>
  )
}

/** The effect someone just played, on their card: the emoji with a ripple. */
export function SoundBadge({ identity, name }: { identity: string; name: string }) {
  const emoji = useSoundboard().shown.get(identity)
  if (!emoji) return null
  return (
    <span className="sound-badge" role="img" aria-label={`${name} played ${emoji}`}>
      {emoji}
    </span>
  )
}
