// SPDX-License-Identifier: AGPL-3.0-only
import { useState, type FormEvent } from 'react'
import { useSubmit } from '../accounts/useSubmit'
import { createChannel, type Category, type ChannelKind } from '../api/communities'
import { Field, FormMessage } from '../components/Field'
import { capacityError, collect, nameError } from '../validation'

export function CreateChannelForm({
  communityId,
  categories = [],
  onCreated,
}: {
  communityId: string
  /** Where it can go (ADR 0036); "auto" puts it with its kind's channels. */
  categories?: Category[]
  onCreated: () => void
}) {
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
        await createChannel(communityId, {
          name: name.trim(),
          kind,
          ...(kind === 'voice' ? { capacity: Number(capacity) } : {}),
          ...(category === 'auto' ? {} : { category_id: category === 'none' ? '' : category }),
        })
        setName('')
        onCreated()
      },
    )
  }

  return (
    <form className="stack-form" onSubmit={submit} noValidate aria-label="New channel">
      <label htmlFor="channel-kind">Channel type</label>
      <select
        id="channel-kind"
        value={kind}
        onChange={(e) => setKind(e.target.value as ChannelKind)}
      >
        <option value="text">Text</option>
        <option value="voice">Voice</option>
      </select>
      {categories.length > 0 && (
        <>
          <label htmlFor="channel-category">Category</label>
          <select
            id="channel-category"
            value={category}
            onChange={(e) => setCategory(e.target.value)}
          >
            <option value="auto">With the other {kind} channels</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
            <option value="none">No category</option>
          </select>
        </>
      )}
      <Field
        label="New channel name"
        maxLength={64}
        value={name}
        onChange={(e) => setName(e.target.value)}
        error={errors.name}
      />
      {kind === 'voice' && (
        <Field
          label="Capacity (2-8 people)"
          type="number"
          min={2}
          max={8}
          value={capacity}
          onChange={(e) => setCapacity(e.target.value)}
          error={errors.capacity}
        />
      )}
      <button type="submit" disabled={busy}>
        {busy ? 'Adding…' : 'Add channel'}
      </button>
      <FormMessage text={message} />
    </form>
  )
}
