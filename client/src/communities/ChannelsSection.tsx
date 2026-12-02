// SPDX-License-Identifier: AGPL-3.0-only
import { useState, type DragEvent, type FormEvent } from 'react'
import {
  createCategory,
  deleteCategory,
  deleteChannel,
  renameCategory,
  renameChannel,
  setLayout,
  type Channel,
} from '../api/communities'
import { ApiError } from '../api/http'
import { FormMessage } from '../components/Field'
import { Icon } from '../ui/Icon'
import { groups, layoutOf, moveCategory, moveChannel, type Group } from './channelLayout'
import { useCommunity } from './communityContext'
import { CreateChannelForm } from './CreateChannelForm'

/** What is being dragged. */
type Dragged = { kind: 'channel' | 'category'; id: string }

/**
 * The owner's channel list (ADR 0036): categories and channels in order,
 * moved by dragging or with the buttons next to them (also by keyboard).
 * Each change saves the whole order at once.
 */
export function ChannelsSection() {
  const { community, categories, channels, reload } = useCommunity()
  const [message, setMessage] = useState<string>()
  // The order just chosen, shown until the server's comes back (new lists).
  const [draft, setDraft] = useState<{ from: [unknown, unknown]; groups: Group[] }>()
  const [dragged, setDragged] = useState<Dragged>()
  const [over, setOver] = useState<string>()
  const [newCategory, setNewCategory] = useState('')

  const current = draft && draft.from[0] === categories && draft.from[1] === channels
  const list = current ? draft.groups : groups(categories, channels)
  const named = list.filter((g) => g.category)

  async function run(action: () => Promise<unknown>, failure: string) {
    try {
      await action()
      setMessage(undefined)
    } catch (e) {
      setDraft(undefined)
      setMessage(e instanceof ApiError ? e.message : failure)
    }
  }

  function save(next: Group[] | null) {
    if (!next) return
    setDraft({ from: [categories, channels], groups: next })
    void run(async () => {
      await setLayout(community.id, layoutOf(next))
      reload()
    }, 'Could not save the order.')
  }

  // --- Buttons: up and down within a group, a category to move into. ---

  function step(group: Group, channel: Channel, by: -1 | 1) {
    const i = group.channels.findIndex((c) => c.id === channel.id)
    const target = group.channels[i + by + (by > 0 ? 1 : 0)]
    save(moveChannel(list, channel.id, group.category?.id ?? null, target?.id ?? null))
  }

  function stepCategory(id: string, by: -1 | 1) {
    const i = named.findIndex((g) => g.category!.id === id)
    const target = named[i + by + (by > 0 ? 1 : 0)]
    save(moveCategory(list, id, target?.category!.id ?? null))
  }

  // --- Dragging. ---

  const dragProps = (d: Dragged) => ({
    draggable: true,
    onDragStart: (e: DragEvent) => {
      e.dataTransfer.effectAllowed = 'move'
      e.dataTransfer.setData('text/plain', d.id)
      setDragged(d)
    },
    onDragEnd: () => {
      setDragged(undefined)
      setOver(undefined)
    },
  })

  /** A place to drop: `key` marks it while something is over it. */
  const dropProps = (key: string, accepts: Dragged['kind'], drop: (d: Dragged) => void) => ({
    onDragOver: (e: DragEvent) => {
      if (dragged?.kind !== accepts) return
      e.preventDefault()
      e.stopPropagation()
      setOver(key)
    },
    onDragLeave: () => setOver((o) => (o === key ? undefined : o)),
    onDrop: (e: DragEvent) => {
      if (dragged?.kind !== accepts) return
      e.preventDefault()
      e.stopPropagation()
      const d = dragged
      setDragged(undefined)
      setOver(undefined)
      drop(d)
    },
  })

  // --- Categories and channels. ---

  function renameChannelPrompt(channel: Channel) {
    const name = window.prompt('New channel name', channel.name)?.trim()
    if (!name || name === channel.name) return
    void run(() => renameChannel(channel.id, name), 'Could not rename the channel.')
  }

  function removeChannel(channel: Channel) {
    // A voice channel's chat goes with it too (ADR 0037).
    if (
      !window.confirm(
        `Delete the channel "${channel.name}" and all its messages? This cannot be undone.`,
      )
    )
      return
    void run(() => deleteChannel(channel.id), 'Could not delete the channel.')
  }

  function renameCategoryPrompt(id: string, current: string) {
    const name = window.prompt('New category name', current)?.trim()
    if (!name || name === current) return
    void run(() => renameCategory(id, name), 'Could not rename the category.')
  }

  function removeCategory(id: string, name: string) {
    if (!window.confirm(`Delete the category "${name}"? Its channels stay, without a category.`))
      return
    void run(() => deleteCategory(id), 'Could not delete the category.')
  }

  function addCategory(event: FormEvent) {
    event.preventDefault()
    const name = newCategory.trim()
    if (!name) return setMessage('Type a name for the category.')
    void run(async () => {
      await createCategory(community.id, name)
      setNewCategory('')
      reload()
    }, 'Could not add the category.')
  }

  return (
    <>
      <h2>Channels</h2>
      <p className="muted">
        Drag channels and categories to change the order, or use the buttons. A category holds text
        and voice channels; channels without one come first.
      </p>
      <FormMessage text={message} />
      <div className="channel-layout">
        {list.map((group) => {
          const cat = group.category
          const key = cat?.id ?? 'none'
          const at = cat ? named.indexOf(group) : -1
          return (
            <section
              key={key}
              className={over === `end-${key}` ? 'layout-group drop-here' : 'layout-group'}
              aria-label={cat ? cat.name : 'Without a category'}
              {...dropProps(`end-${key}`, 'channel', (d) =>
                save(moveChannel(list, d.id, cat?.id ?? null)),
              )}
            >
              {cat ? (
                <div
                  className={
                    over === `cat-${key}` ? 'layout-category drop-before' : 'layout-category'
                  }
                  {...dragProps({ kind: 'category', id: cat.id })}
                  {...dropProps(`cat-${key}`, 'category', (d) =>
                    save(moveCategory(list, d.id, cat.id)),
                  )}
                >
                  <span className="grip" aria-hidden="true">
                    ⋮⋮
                  </span>
                  <strong>{cat.name}</strong>
                  <span className="actions">
                    <button
                      type="button"
                      className="secondary"
                      aria-label={`Move category ${cat.name} up`}
                      disabled={at === 0}
                      onClick={() => stepCategory(cat.id, -1)}
                    >
                      ↑
                    </button>
                    <button
                      type="button"
                      className="secondary"
                      aria-label={`Move category ${cat.name} down`}
                      disabled={at === named.length - 1}
                      onClick={() => stepCategory(cat.id, 1)}
                    >
                      ↓
                    </button>
                    <button
                      type="button"
                      className="secondary"
                      onClick={() => renameCategoryPrompt(cat.id, cat.name)}
                    >
                      Rename
                    </button>
                    <button
                      type="button"
                      className="quiet-danger"
                      onClick={() => removeCategory(cat.id, cat.name)}
                    >
                      Delete
                    </button>
                  </span>
                </div>
              ) : (
                <div className="layout-category loose">Without a category</div>
              )}
              {group.channels.length === 0 && <p className="muted layout-empty">No channels</p>}
              {group.channels.map((c, i) => (
                <div
                  key={c.id}
                  className={over === `ch-${c.id}` ? 'channel-row drop-before' : 'channel-row'}
                  {...dragProps({ kind: 'channel', id: c.id })}
                  {...dropProps(`ch-${c.id}`, 'channel', (d) =>
                    save(moveChannel(list, d.id, cat?.id ?? null, c.id)),
                  )}
                >
                  <span className="channel-name">
                    <span className="grip" aria-hidden="true">
                      ⋮⋮
                    </span>
                    {c.kind === 'text' ? <Icon name="hash" /> : <Icon name="speaker" />} {c.name}
                  </span>
                  <span className="actions">
                    <select
                      aria-label={`Category of ${c.name}`}
                      value={cat?.id ?? ''}
                      onChange={(e) => save(moveChannel(list, c.id, e.target.value || null))}
                    >
                      <option value="">No category</option>
                      {named.map((g) => (
                        <option key={g.category!.id} value={g.category!.id}>
                          {g.category!.name}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      className="secondary"
                      aria-label={`Move ${c.name} up`}
                      disabled={i === 0}
                      onClick={() => step(group, c, -1)}
                    >
                      ↑
                    </button>
                    <button
                      type="button"
                      className="secondary"
                      aria-label={`Move ${c.name} down`}
                      disabled={i === group.channels.length - 1}
                      onClick={() => step(group, c, 1)}
                    >
                      ↓
                    </button>
                    <button
                      type="button"
                      className="secondary"
                      onClick={() => renameChannelPrompt(c)}
                    >
                      Rename
                    </button>
                    <button type="button" className="quiet-danger" onClick={() => removeChannel(c)}>
                      Delete
                    </button>
                  </span>
                </div>
              ))}
            </section>
          )
        })}
        {dragged?.kind === 'category' && (
          <div
            className={over === 'cat-end' ? 'layout-end drop-before' : 'layout-end'}
            {...dropProps('cat-end', 'category', (d) => save(moveCategory(list, d.id)))}
          >
            Move to the end
          </div>
        )}
      </div>

      <h3>New category</h3>
      <form className="field-inline" onSubmit={addCategory} aria-label="New category">
        <input
          aria-label="New category name"
          maxLength={32}
          value={newCategory}
          onChange={(e) => setNewCategory(e.target.value)}
        />
        <button type="submit">Add category</button>
      </form>

      <h3>New channel</h3>
      <CreateChannelForm communityId={community.id} categories={categories} onCreated={reload} />
    </>
  )
}
