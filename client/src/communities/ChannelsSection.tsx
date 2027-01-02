// SPDX-License-Identifier: AGPL-3.0-only
import { useTranslation } from 'react-i18next'
import { useId, useRef, useState, type DragEvent, type FormEvent } from 'react'
import {
  createCategory,
  deleteCategory,
  deleteChannel,
  renameCategory,
  renameChannel,
  setAnnouncement,
  setLayout,
  type Channel,
} from '../api/communities'
import { ApiError } from '../api/http'
import { FormMessage } from '../components/Field'
import { Icon, type IconName } from '../ui/Icon'
import { groups, layoutOf, moveCategory, moveChannel, type Group } from './channelLayout'
import { useCommunity } from './communityContext'
import { CreateChannelForm } from './CreateChannelForm'
import { channelIcon } from './channelIcon'
import { confirmAction } from '../ui/confirm'

/** Runs actions one after the other, whether the one before held or not. */
function turns() {
  let last: Promise<unknown> = Promise.resolve()
  return (action: () => Promise<unknown>) => {
    const done = last.then(action)
    last = done.catch(() => {})
    return done
  }
}

/** What is being dragged. */
type Dragged = { kind: 'channel' | 'category'; id: string }

/**
 * The owner's channel list (ADR 0036): categories and channels in order,
 * moved by dragging or with the buttons next to them (also by keyboard).
 * Each change saves the whole order at once.
 */
export function ChannelsSection() {
  const { t } = useTranslation()
  const { community, categories, channels, reload, shown } = useCommunity()
  const [message, setMessage] = useState<string>()
  // The order just chosen, shown until the server's comes back: the reload
  // asked for once it is saved (`until`), or a later one. Any answer before it
  // is to an earlier change: showing that would undo this one for a moment,
  // and a press then would start from there.
  const [draft, setDraft] = useState<{ groups: Group[]; until?: number }>()
  const [dragged, setDragged] = useState<Dragged>()
  const [over, setOver] = useState<string>()
  const [newCategory, setNewCategory] = useState('')
  // An empty name is said under its field, which takes the focus.
  const [categoryError, setCategoryError] = useState<string>()
  const categoryInput = useRef<HTMLInputElement>(null)
  const categoryErrorId = useId()
  // The row being renamed in place (ADR 0097), its id.
  const [renaming, setRenaming] = useState<string>()

  const current = draft && (draft.until === undefined || shown < draft.until)
  const list = current ? draft.groups : groups(categories, channels)
  const named = list.filter((g) => g.category)

  // One change after the other (ADR 0155): quick moves arrive in order, and a
  // new channel does not overtake an order saved without it, which the server
  // then refuses.
  const [inTurn] = useState(turns)

  /** True once it is done; else the message says why not. */
  async function run(action: () => Promise<unknown>, failure: string): Promise<boolean> {
    try {
      await inTurn(action)
      setMessage(undefined)
      return true
    } catch (e) {
      setDraft(undefined)
      setMessage(e instanceof ApiError ? e.message : failure)
      return false
    }
  }

  function save(next: Group[] | null) {
    if (!next) return
    const chosen = { groups: next }
    setDraft(chosen)
    void run(async () => {
      await setLayout(community.id, layoutOf(next))
      const until = reload()
      setDraft((d) => (d === chosen ? { groups: next, until } : d))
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
    // Not while a name is edited: the field's text is selected, not dragged.
    draggable: renaming === undefined,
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

  /** Another row may be open by the time this one is saved. */
  const doneRenaming = (id: string) => setRenaming((now) => (now === id ? undefined : now))

  function saveChannelName(channel: Channel, name: string) {
    if (!name || name === channel.name) return true
    return run(() => renameChannel(channel.id, name), t('communities.couldNotRenameTheChannel'))
  }

  async function removeChannel(channel: Channel) {
    // A voice channel's chat goes with it too (ADR 0037).
    const text = t('communities.deleteTheChannelAndAll', { name: channel.name })
    if (!(await confirmAction(text, t('ui.deleteIt')))) return
    void run(() => deleteChannel(channel.id), t('communities.couldNotDeleteTheChannel'))
  }

  function saveCategoryName(id: string, current: string, name: string) {
    if (!name || name === current) return true
    return run(() => renameCategory(id, name), t('communities.couldNotRenameTheCategory'))
  }

  async function removeCategory(id: string, name: string) {
    const text = t('communities.deleteTheCategoryItsChannels', { name })
    if (!(await confirmAction(text, t('ui.deleteIt')))) return
    void run(() => deleteCategory(id), t('communities.couldNotDeleteTheCategory'))
  }

  function addCategory(event: FormEvent) {
    event.preventDefault()
    const name = newCategory.trim()
    if (!name) {
      setCategoryError(t('communities.typeANameForThe'))
      categoryInput.current?.focus()
      return
    }
    setCategoryError(undefined)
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
                  {renaming === cat.id ? (
                    <NameEditor
                      label={t('communities.renameNamed', { name: cat.name })}
                      initial={cat.name}
                      maxLength={32}
                      onSave={(name) => saveCategoryName(cat.id, cat.name, name)}
                      onDone={() => doneRenaming(cat.id)}
                    />
                  ) : (
                    <strong>{cat.name}</strong>
                  )}
                  <span className="actions" hidden={renaming === cat.id}>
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
                    {/* The announcement switch's place: the columns line up. */}
                    <span className="row-tool-space" aria-hidden="true" />
                    <RowTool
                      icon="edit"
                      label={t('communities.renameNamed', { name: cat.name })}
                      onClick={() => setRenaming(cat.id)}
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
                    <Icon name={channelIcon(c)} />{' '}
                    {renaming === c.id ? (
                      <NameEditor
                        label={t('communities.renameNamed', { name: c.name })}
                        initial={c.name}
                        maxLength={64}
                        onSave={(name) => saveChannelName(c, name)}
                        onDone={() => doneRenaming(c.id)}
                      />
                    ) : (
                      c.name
                    )}
                  </span>
                  <span className="actions" hidden={renaming === c.id}>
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
                    {c.kind !== 'text' && <span className="row-tool-space" aria-hidden="true" />}
                    {c.kind === 'text' && (
                      <RowTool
                        icon="megaphone"
                        label={t('communities.announcementChannelNamed', { name: c.name })}
                        pressed={!!c.announcement}
                        onClick={() =>
                          void run(
                            () => setAnnouncement(c.id, !c.announcement),
                            t('communities.couldNotChangeTheChannel'),
                          )
                        }
                      />
                    )}
                    <RowTool
                      icon="edit"
                      label={t('communities.renameNamed', { name: c.name })}
                      onClick={() => setRenaming(c.id)}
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
        className="field-inline new-category"
        onSubmit={addCategory}
        aria-label={t('communities.newCategory')}
      >
        <input
          ref={categoryInput}
          aria-label={t('communities.newCategoryName')}
          aria-invalid={categoryError ? true : undefined}
          aria-describedby={categoryError ? categoryErrorId : undefined}
          maxLength={32}
          value={newCategory}
          onChange={(e) => {
            setNewCategory(e.target.value)
            setCategoryError(undefined)
          }}
        />
        <button type="submit">{t('communities.addCategory')}</button>
      </form>
      {categoryError && (
        <p id={categoryErrorId} className="field-error" role="alert">
          {categoryError}
        </p>
      )}

      <h3>{t('communities.newChannel')}</h3>
      <CreateChannelForm
        communityId={community.id}
        categories={categories}
        inTurn={inTurn}
        onCreated={reload}
      />
    </>
  )
}

/**
 * A name edited in place (ADR 0097), not in the browser's prompt: Enter or
 * the check saves, Escape or the cross puts the name back. It stays open until
 * the name is saved: one that is not is still there to send again (ADR 0216).
 */
export function NameEditor({
  label,
  initial,
  maxLength,
  onSave,
  onDone,
}: {
  label: string
  initial: string
  maxLength: number
  /** False when it could not be saved; the one who saves says why. */
  onSave: (name: string) => boolean | Promise<boolean>
  /** Saved, or left as it was. */
  onDone: () => void
}) {
  const { t } = useTranslation()
  const [name, setName] = useState(initial)
  const saving = useRef(false)

  async function save(event: FormEvent) {
    event.preventDefault()
    if (saving.current) return
    saving.current = true
    const saved = await onSave(name.trim())
    saving.current = false
    if (saved) onDone()
  }

  return (
    <form className="name-editor" aria-label={label} onSubmit={(e) => void save(e)}>
      <input
        aria-label={label}
        maxLength={maxLength}
        value={name}
        autoFocus
        onFocus={(e) => e.currentTarget.select()}
        onChange={(e) => setName(e.target.value)}
        onKeyDown={(e) => {
          if (e.key !== 'Escape') return
          // Only the edit ends, not the settings dialog around it.
          e.stopPropagation()
          e.nativeEvent.stopImmediatePropagation()
          onDone()
        }}
      />
      <button
        type="submit"
        className="icon-button row-tool"
        aria-label={t('communities.save')}
        title={t('communities.save')}
      >
        <Icon name="check" />
      </button>
      <button
        type="button"
        className="icon-button row-tool"
        aria-label={t('communities.cancel')}
        title={t('communities.cancel')}
        onClick={onDone}
      >
        <Icon name="close" />
      </button>
    </form>
  )
}

/**
 * Rename or delete on a row (ADR 0095): a small icon button, named for the
 * row it acts on; a delete turns red only when pointed at or focused.
 */
export function RowTool({
  icon,
  label,
  danger,
  pressed,
  onClick,
}: {
  icon: IconName
  label: string
  danger?: boolean
  /** A switch (ADR 0131): on or off. */
  pressed?: boolean
  onClick: () => void
}) {
  return (
    <button
      type="button"
      className={danger ? 'icon-button row-tool danger' : 'icon-button row-tool'}
      aria-label={label}
      aria-pressed={pressed}
      title={label}
      onClick={onClick}
    >
      <Icon name={icon} />
    </button>
  )
}
