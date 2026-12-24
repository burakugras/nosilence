// SPDX-License-Identifier: AGPL-3.0-only
import { useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { saveWelcome } from '../api/communities'
import { ApiError } from '../api/http'
import { FormMessage } from '../components/Field'
import { Icon } from '../ui/Icon'

const MAX_WELCOME = 1000
const MAX_RULES = 15
const MAX_RULE = 300

/**
 * The owner writes the welcome screen (ADR 0125): a welcome text and up to
 * fifteen rules. Blank rules are left out when saved.
 */
export function WelcomeSetting({
  id,
  welcome,
  rules,
}: {
  id: string
  welcome: string | null | undefined
  rules: string[] | undefined
}) {
  const { t } = useTranslation()
  const [text, setText] = useState(welcome ?? '')
  const [list, setList] = useState<string[]>(rules?.length ? rules : [''])
  const [saving, setSaving] = useState(false)
  const [message, setMessage] = useState<string>()
  const [done, setDone] = useState(false)

  const change = (i: number, value: string) => {
    setDone(false)
    setList((now) => now.map((r, at) => (at === i ? value : r)))
  }

  async function save(event: FormEvent) {
    event.preventDefault()
    setSaving(true)
    setMessage(undefined)
    setDone(false)
    try {
      const saved = await saveWelcome(id, text, list)
      setText(saved.welcome ?? '')
      setList(saved.rules.length ? saved.rules : [''])
      setDone(true)
    } catch (e) {
      setMessage(
        e instanceof ApiError
          ? (e.field('rules') ?? e.field('welcome') ?? e.message)
          : t('welcome.couldNotSave'),
      )
    } finally {
      setSaving(false)
    }
  }

  return (
    <form className="welcome-setting" onSubmit={(e) => void save(e)}>
      <h3>{t('welcome.settingTitle')}</h3>
      <p className="muted">{t('welcome.settingHint')}</p>
      <label htmlFor="welcome-text">{t('welcome.welcomeLabel')}</label>
      <textarea
        id="welcome-text"
        rows={3}
        maxLength={MAX_WELCOME}
        value={text}
        onChange={(e) => {
          setText(e.target.value)
          setDone(false)
        }}
      />
      <fieldset className="welcome-rule-list">
        <legend>{t('welcome.rulesLabel')}</legend>
        <ol>
          {list.map((rule, i) => (
            <li key={i}>
              <input
                aria-label={t('welcome.ruleLabel', { n: i + 1 })}
                value={rule}
                maxLength={MAX_RULE}
                onChange={(e) => change(i, e.target.value)}
              />
              <button
                type="button"
                className="icon-button row-tool danger"
                aria-label={t('welcome.removeRule', { n: i + 1 })}
                title={t('welcome.removeRule', { n: i + 1 })}
                onClick={() => {
                  setDone(false)
                  setList((now) => (now.length > 1 ? now.filter((_, at) => at !== i) : ['']))
                }}
              >
                <Icon name="trash" />
              </button>
            </li>
          ))}
        </ol>
        <button
          type="button"
          className="secondary"
          disabled={list.length >= MAX_RULES}
          onClick={() => setList((now) => [...now, ''])}
        >
          <Icon name="plus" /> {t('welcome.addRule')}
        </button>
      </fieldset>
      <div className="welcome-setting-save">
        <button type="submit" disabled={saving}>
          {t('welcome.save')}
        </button>
        {done && (
          <span className="muted" role="status">
            {t('welcome.saved')}
          </span>
        )}
      </div>
      <FormMessage text={message} />
    </form>
  )
}
