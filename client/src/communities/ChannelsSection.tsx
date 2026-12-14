// SPDX-License-Identifier: AGPL-3.0-only
import { useTranslation } from 'react-i18next'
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
import { Icon, type IconName } from '../ui/Icon'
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
  const { t } = useTranslation()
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
    }, t('communities.couldNotSaveTheOrder'))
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
    const name = window.prompt(t('communities.newChannelName'), channel.name)?.trim()
    if (!name || name === channel.name) return
    void run(() => renameChannel(channel.id, name), t('communities.couldNotRenameTheChannel'))
  }

  function removeChannel(channel: Channel) {
    // A voice channel's chat goes with it too (ADR 0037).
    if (!window.confirm(t('communities.deleteTheChannelAndAll', { name: channel.name }))) return
    void run(() => deleteChannel(channel.id), t('communities.couldNotDeleteTheChannel'))
  }

  function renameCategoryPrompt(id: string, current: string) {
    const name = window.prompt(t('communities.newCategoryName'), current)?.trim()
    if (!name || name === current) return
    void run(() => renameCategory(id, name), t('communities.couldNotRenameTheCategory'))
  }

  function removeCategory(id: string, name: string) {
    if (!window.confirm(t('communities.deleteTheCategoryItsChannels', { name }))) return
    void run(() => deleteCategory(id), t('communities.couldNotDeleteTheCategory'))
  }

  function addCategory(event: FormEvent) {
    event.preventDefault()
    const name = newCategory.trim()
    if (!name) return setMessage(t('communities.typeANameForThe'))
    void run(async () => {
      await createCategory(community.id, name)
      setNewCategory('')
      reload()
    }, t('communities.couldNotAddTheCategory'))
  }

  return (
    <>
      <h2>{t('communities.channels2')}</h2>
      <p className="muted">{t('communities.dragChannelsAndCategoriesTo')}</p>
      <FormMessage text={message} />
      <div className="channel-layout">
        {list.map((group) => {
          const cat = group.category
          // The group without a category shows only with channels in it; while
          // a channel is dragged, an empty one waits at the end instead (below),
          // so nothing moves under the pointer.
          if (!cat && group.channels.length === 0) return null
          const key = cat?.id ?? 'none'
          const at = cat ? named.indexOf(group) : -1
          return (
            <section
              key={key}
              className={over === `end-${key}` ? 'layout-group drop-here' : 'layout-group'}
              aria-label={cat ? cat.name : t('communities.withoutACategory')}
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
                      aria-label={t('communities.moveCategoryUp', { name: cat.name })}
                      disabled={at === 0}
                      onClick={() => stepCategory(cat.id, -1)}
                    >
                      ↑
                    </button>
                    <button
                      type="button"
                      className="secondary"
                      aria-label={t('communities.moveCategoryDown', { name: cat.name })}
                      disabled={at === named.length - 1}
                      onClick={() => stepCategory(cat.id, 1)}
                    >
                      ↓
                    </button>
                    <RowTool
                      icon="edit"
                      label={t('communities.renameNamed', { name: cat.name })}
                      onClick={() => renameCategoryPrompt(cat.id, cat.name)}
                    />
                    <RowTool
                      icon="trash"
                      danger
                      label={t('communities.deleteNamed', { name: cat.name })}
                      onClick={() => removeCategory(cat.id, cat.name)}
                    />
                  </span>
                </div>
              ) : (
                <div className="layout-category loose">{t('communities.withoutACategory')}</div>
              )}
              {group.channels.length === 0 && (
                <p className="muted layout-empty">{t('communities.noChannels')}</p>
              )}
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
                      aria-label={t('communities.categoryOf', { name: c.name })}
                      value={cat?.id ?? ''}
                      onChange={(e) => save(moveChannel(list, c.id, e.target.value || null))}
                    >
                      <option value="">{t('communities.noCategory')}</option>
                      {named.map((g) => (
                        <option key={g.category!.id} value={g.category!.id}>
                          {g.category!.name}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      className="secondary"
                      aria-label={t('communities.moveUp', { name: c.name })}
                      disabled={i === 0}
                      onClick={() => step(group, c, -1)}
                    >
                      ↑
                    </button>
                    <button
                      type="button"
                      className="secondary"
                      aria-label={t('communities.moveDown', { name: c.name })}
                      disabled={i === group.channels.length - 1}
                      onClick={() => step(group, c, 1)}
                    >
                      ↓
                    </button>
                    <RowTool
                      icon="edit"
                      label={t('communities.renameNamed', { name: c.name })}
                      onClick={() => renameChannelPrompt(c)}
                    />
                    <RowTool
                      icon="trash"
                      danger
                      label={t('communities.deleteNamed', { name: c.name })}
                      onClick={() => removeChannel(c)}
                    />
                  </span>
                </div>
              ))}
            </section>
          )
        })}
        {dragged?.kind === 'channel' && !list.some((g) => !g.category && g.channels.length > 0) && (
          <div
            className={over === 'loose-end' ? 'layout-end drop-before' : 'layout-end'}
            {...dropProps('loose-end', 'channel', (d) => save(moveChannel(list, d.id, null)))}
          >
            {t('communities.dropToTakeOut')}
          </div>
        )}
        {dragged?.kind === 'category' && (
          <div
            className={over === 'cat-end' ? 'layout-end drop-before' : 'layout-end'}
            {...dropProps('cat-end', 'category', (d) => save(moveCategory(list, d.id)))}
          >
            {t('communities.moveToTheEnd')}
          </div>
        )}
      </div>

      <h3>{t('communities.newCategory')}</h3>
      <form
        className="field-inline"
        onSubmit={addCategory}
        aria-label={t('communities.newCategory')}
      >
        <input
          aria-label={t('communities.newCategoryName')}
          maxLength={32}
          value={newCategory}
          onChange={(e) => setNewCategory(e.target.value)}
        />
        <button type="submit">{t('communities.addCategory')}</button>
      </form>

      <h3>{t('communities.newChannel')}</h3>
      <CreateChannelForm communityId={community.id} categories={categories} onCreated={reload} />
    </>
  )
}

/**
 * Rename or delete on a row (ADR 0095): a small icon button, named for the
 * row it acts on; a delete turns red only when pointed at or focused.
 */
function RowTool({
  icon,
  label,
  danger,
  onClick,
}: {
  icon: IconName
  label: string
  danger?: boolean
  onClick: () => void
}) {
  return (
    <button
      type="button"
      className={danger ? 'icon-button row-tool danger' : 'icon-button row-tool'}
      aria-label={label}
      title={label}
      onClick={onClick}
    >
      <Icon name={icon} />
    </button>
  )
}
