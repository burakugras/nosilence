// SPDX-License-Identifier: AGPL-3.0-only
import { useTranslation } from 'react-i18next'
import { useState, type FormEvent } from 'react'
import { useSubmit } from '../accounts/useSubmit'
import { createChannel, type Category, type ChannelKind } from '../api/communities'
import { Field, FormMessage } from '../components/Field'
import { capacityError, collect, nameError } from '../validation'

export function CreateChannelForm({
  communityId,
  categories = [],
  inTurn = (action) => action(),
  onCreated,
}: {
  communityId: string
  /** Where it can go (ADR 0036); "auto" puts it with its kind's channels. */
  categories?: Category[]
  /** Runs the request after the page's earlier changes (ADR 0155). */
  inTurn?: (action: () => Promise<unknown>) => Promise<unknown>
  onCreated: () => void
}) {
  const { t } = useTranslation()
  const [category, setCategory] = useState('auto')
  const [name, setName] = useState('')
  const [kind, setKind] = useState<ChannelKind>('text')
  const [capacity, setCapacity] = useState('8')
  const { busy, errors, message, run } = useSubmit()

  function submit(event: FormEvent) {
    event.preventDefault()
    void run(
      collect({
        name: nameError(name, 32),
        capacity: kind === 'voice' ? capacityError(capacity) : undefined,
      }),
      async () => {
        await inTurn(() =>
          createChannel(communityId, {
            name: name.trim(),
            kind,
            ...(kind === 'voice' ? { capacity: Number(capacity) } : {}),
            ...(category === 'auto' ? {} : { category_id: category === 'none' ? '' : category }),
          }),
        )
        setName('')
        onCreated()
      },
    )
  }

  return (
    <form
      className="stack-form"
      onSubmit={submit}
      noValidate
      aria-label={t('communities.newChannel')}
    >
      <label htmlFor="channel-kind">{t('communities.channelType')}</label>
      <select
        id="channel-kind"
        value={kind}
        onChange={(e) => setKind(e.target.value as ChannelKind)}
      >
        <option value="text">{t('communities.text')}</option>
        <option value="voice">{t('communities.voice')}</option>
      </select>
      {categories.length > 0 && (
        <>
          <label htmlFor="channel-category">{t('communities.category')}</label>
          <select
            id="channel-category"
            value={category}
            onChange={(e) => setCategory(e.target.value)}
          >
            <option value="auto">
              {kind === 'voice'
                ? t('communities.withTheOtherVoiceChannels')
                : t('communities.withTheOtherTextChannels')}
            </option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
            <option value="none">{t('communities.noCategory')}</option>
          </select>
        </>
      )}
      <Field
        label={t('communities.newChannelName')}
        maxLength={64}
        value={name}
        onChange={(e) => setName(e.target.value)}
        error={errors.name}
      />
      {kind === 'voice' && (
        <Field
          label={t('communities.capacity28People')}
          type="number"
          min={2}
          max={8}
          value={capacity}
          onChange={(e) => setCapacity(e.target.value)}
          error={errors.capacity}
        />
      )}
      <button type="submit" disabled={busy}>
        {busy ? t('communities.adding') : t('communities.addChannel')}
      </button>
      <FormMessage text={message} />
    </form>
  )
}
