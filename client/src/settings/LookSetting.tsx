// SPDX-License-Identifier: AGPL-3.0-only
import { useTranslation } from 'react-i18next'
import type { User } from '../api/accounts'
import { saveLook } from '../api/profile'
import { FormMessage } from '../components/Field'
import { useMyProfile } from '../presence/myProfile'
import { FigureArt } from '../ui/Avatar'
import { FIGURE_COLOURS, figureFor, PATTERNS, type FigureColour, type Pattern } from '../ui/colors'
import { useLiveChoice } from '../ui/useLiveChoice'

/**
 * The pattern and colour of the user's card and generated picture (ADR 0160).
 * Until one is chosen, the ones their id gives are marked.
 */
export function LookSetting({ user, onSaved }: { user: User; onSaved: (user: User) => void }) {
  const { t } = useTranslation()
  const { look } = useMyProfile()
  const { value, change, failed } = useLiveChoice(look, async (next) =>
    onSaved(await saveLook(next)),
  )
  const { pattern, colour } = figureFor(user.id, value)

  return (
    <section className="look-setting" aria-labelledby="look-heading">
      <h3 id="look-heading">{t('settings.profile.patternAndColour')}</h3>
      <div role="radiogroup" aria-label={t('settings.profile.pattern')} className="look-options">
        {PATTERNS.map((name) => (
          <Option
            key={name}
            group="look-pattern"
            label={t(`settings.profile.pattern_${name}`)}
            on={pattern === name}
            onChoose={() => void change(`${name}.${colour}`)}
          >
            <Figure id={user.id} pattern={name} colour={colour} />
          </Option>
        ))}
      </div>
      <div role="radiogroup" aria-label={t('settings.profile.colour')} className="look-options">
        {FIGURE_COLOURS.map((name) => {
          const { bg, fg } = figureFor(user.id, `${pattern}.${name}`)
          return (
            <Option
              key={name}
              group="look-colour"
              label={t(`settings.profile.colour_${name}`)}
              on={colour === name}
              onChoose={() => void change(`${pattern}.${name}`)}
            >
              <span
                className="look-swatch"
                style={{ background: `linear-gradient(135deg, ${bg} 50%, ${fg} 50%)` }}
              />
            </Option>
          )
        })}
      </div>
      <p className="muted look-pattern-note">{t('settings.profile.patternShows')}</p>
      {value !== null && (
        <button type="button" className="secondary" onClick={() => void change(null)}>
          {t('settings.profile.patternAutomatic')}
        </button>
      )}
      <FormMessage
        text={failed ? t('settings.profile.couldNotSaveThePattern') : undefined}
        reserve={false}
      />
    </section>
  )
}

function Figure({ id, pattern, colour }: { id: string; pattern: Pattern; colour: FigureColour }) {
  const look = `${pattern}.${colour}`
  return (
    <span className="look-swatch" style={{ background: figureFor(id, look).bg }}>
      <FigureArt id={id} look={look} />
    </span>
  )
}

function Option({
  group,
  label,
  on,
  onChoose,
  children,
}: {
  group: string
  label: string
  on: boolean
  onChoose: () => void
  children: React.ReactNode
}) {
  return (
    <label className={on ? 'look-option on' : 'look-option'} title={label}>
      <input type="radio" name={group} aria-label={label} checked={on} onChange={onChoose} />
      {children}
    </label>
  )
}
