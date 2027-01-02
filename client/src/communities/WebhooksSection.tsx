// SPDX-License-Identifier: AGPL-3.0-only
import { EmptyState } from '../ui/EmptyState'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Awaited } from '../ui/Awaited'
import { useTranslation } from 'react-i18next'
import { ApiError } from '../api/http'
import {
  createWebhook,
  deleteWebhook,
  listWebhooks,
  removeWebhookAvatar,
  renameWebhook,
  renewWebhook,
  setWebhookAvatar,
  type Webhook,
} from '../api/webhooks'
import { FormMessage } from '../components/Field'
import { Avatar } from '../ui/Avatar'
import { AVATAR_PX, renderAvatar } from '../ui/avatarImage'
import { confirmAction } from '../ui/confirm'
import { copyText } from '../ui/copyText'
import { Icon } from '../ui/Icon'
import { NameEditor, RowTool } from './ChannelsSection'
import { useCommunity } from './communityContext'
import { useModerationChanges } from './moderationChanges'
import { agoText } from './threads'

const MAX_NAME = 80

/**
 * Owners and moderators: the webhooks of the community's text channels (ADR
 * 0123). A new or renewed link is shown once; the server keeps a hash.
 */
export function WebhooksSection() {
  const { t } = useTranslation()
  const { community, channels } = useCommunity()
  const text = channels.filter((c) => c.kind === 'text')
  const [channelId, setChannelId] = useState(text[0]?.id)
  const channel = text.find((c) => c.id === channelId) ?? text[0]
  const [hooks, setHooks] = useState<Webhook[]>()
  const [name, setName] = useState('')
  const [link, setLink] = useState<{ id: string; url: string }>()
  const [copied, setCopied] = useState(false)
  const [renaming, setRenaming] = useState<string>()
  const [message, setMessage] = useState<string>()
  const [notLoaded, setNotLoaded] = useState(false)
  const picker = useRef<HTMLInputElement>(null)
  const pictureFor = useRef<string>(undefined)

  const shownId = channel?.id

  // Each change asks for the list again.
  const [version, setVersion] = useState(0)
  const load = () => setVersion((v) => v + 1)
  useModerationChanges(community.id, load)

  useEffect(() => {
    if (!shownId) return
    let live = true
    listWebhooks(shownId)
      .then((list) => {
        if (!live) return
        setHooks(list)
        setNotLoaded(false)
      })
      .catch(() => live && setNotLoaded(true))
    return () => {
      live = false
    }
  }, [shownId, version])

  const failed = (e: unknown) =>
    setMessage(e instanceof ApiError ? (e.field('name') ?? e.message) : t('webhooks.couldNotSave'))

  function shown(url: string, id: string) {
    setLink({ id, url })
    setCopied(false)
  }

  async function create(event: FormEvent) {
    event.preventDefault()
    if (!channel) return
    setMessage(undefined)
    try {
      const made = await createWebhook(channel.id, name.trim())
      setName('')
      shown(made.url, made.webhook.id)
      load()
    } catch (e) {
      failed(e)
    }
  }

  async function act(run: () => Promise<unknown>): Promise<boolean> {
    setMessage(undefined)
    try {
      await run()
      load()
      return true
    } catch (e) {
      failed(e)
      return false
    }
  }

  async function renew(h: Webhook) {
    const sure = await confirmAction(
      t('webhooks.renewConfirm', { name: h.name }),
      t('webhooks.renewAction'),
    )
    if (sure)
      await act(async () => {
        const { url } = await renewWebhook(h.id)
        shown(url, h.id)
      })
  }

  async function remove(h: Webhook) {
    const sure = await confirmAction(
      t('webhooks.deleteConfirm', { name: h.name }),
      t('webhooks.deleteAction'),
    )
    if (sure)
      await act(async () => {
        await deleteWebhook(h.id)
        if (link?.id === h.id) setLink(undefined)
      })
  }

  async function picture(file: File | undefined) {
    const id = pictureFor.current
    if (!file || !id) return
    if (!file.type.startsWith('image/')) return setMessage(t('webhooks.chooseAPicture'))
    await act(async () => {
      const bitmap = await createImageBitmap(file)
      await setWebhookAvatar(id, await renderAvatar(bitmap, { zoom: 1, x: 0, y: 0 }, AVATAR_PX))
    })
  }

  if (!channel) return <p className="muted">{t('webhooks.noTextChannels')}</p>

  return (
    <div className="webhooks-section">
      <p className="muted">{t('webhooks.intro')}</p>
      <p className="webhooks-plain">
        <Icon name="eye" /> {t('webhooks.notEncrypted')}
      </p>
      <form className="stack-form" onSubmit={(e) => void create(e)}>
        <label htmlFor="webhook-channel">{t('webhooks.channel')}</label>
        <select
          id="webhook-channel"
          value={channel.id}
          onChange={(e) => {
            setChannelId(e.target.value)
            setHooks(undefined)
            setLink(undefined)
          }}
        >
          {text.map((c) => (
            <option key={c.id} value={c.id}>
              #{c.name}
            </option>
          ))}
        </select>
        <label htmlFor="webhook-name">{t('webhooks.name')}</label>
        <input
          id="webhook-name"
          value={name}
          maxLength={MAX_NAME}
          onChange={(e) => setName(e.target.value)}
        />
        <button type="submit" disabled={name.trim() === ''}>
          {t('webhooks.create')}
        </button>
        <FormMessage text={message} />
      </form>

      {link && (
        <div className="invite-link" role="status">
          <p>{t('webhooks.linkOnce')}</p>
          <div className="invite-link-row">
            <input
              readOnly
              value={link.url}
              aria-label={t('webhooks.link')}
              onFocus={(e) => e.target.select()}
            />
            <button
              type="button"
              className="secondary"
              onClick={async () => (await copyText(link.url)) && setCopied(true)}
            >
              {copied ? t('webhooks.copied') : t('webhooks.copy')}
            </button>
          </div>
        </div>
      )}

      <input
        ref={picker}
        type="file"
        accept="image/*"
        hidden
        onChange={(e) => {
          void picture(e.target.files?.[0])
          e.target.value = ''
        }}
      />

      {channel && !hooks && (
        <Awaited failed={notLoaded} again={load} kind="people" rows={2} className="compact" />
      )}
      {hooks && notLoaded && <FormMessage reserve={false} text={t('webhooks.couldNotLoad')} />}
      {hooks && hooks.length === 0 && (
        <EmptyState className="compact">
          <p>{t('webhooks.none')}</p>
        </EmptyState>
      )}
      {hooks && hooks.length > 0 && (
        <ul className="webhook-list" aria-label={t('webhooks.list', { channel: channel.name })}>
          {hooks.map((h) => (
            <li key={h.id}>
              <Avatar id={h.id} name={h.name} avatar={h.avatar} of="webhook" />
              <span className="webhook-who">
                {renaming === h.id ? (
                  <NameEditor
                    label={t('webhooks.rename', { name: h.name })}
                    initial={h.name}
                    maxLength={MAX_NAME}
                    onSave={(next) =>
                      !next || next === h.name || act(() => renameWebhook(h.id, next))
                    }
                    onDone={() => setRenaming((now) => (now === h.id ? undefined : now))}
                  />
                ) : (
                  <>
                    <strong>{h.name}</strong>
                    <span className="muted">
                      {h.stopped
                        ? t('webhooks.stopped')
                        : h.last_used_at
                          ? t('webhooks.lastUsed', { value: agoText(h.last_used_at) })
                          : t('webhooks.neverUsed')}
                    </span>
                  </>
                )}
              </span>
              <span className="actions" hidden={renaming === h.id}>
                <RowTool
                  icon="edit"
                  label={t('webhooks.rename', { name: h.name })}
                  onClick={() => setRenaming(h.id)}
                />
                <RowTool
                  icon="image"
                  label={t('webhooks.picture', { name: h.name })}
                  onClick={() => {
                    pictureFor.current = h.id
                    picker.current?.click()
                  }}
                />
                {h.avatar && (
                  <RowTool
                    icon="close"
                    label={t('webhooks.removePicture', { name: h.name })}
                    onClick={() => void act(() => removeWebhookAvatar(h.id))}
                  />
                )}
                <RowTool
                  icon="repeat"
                  label={t('webhooks.renew', { name: h.name })}
                  onClick={() => void renew(h)}
                />
                <RowTool
                  icon="trash"
                  danger
                  label={t('webhooks.delete', { name: h.name })}
                  onClick={() => void remove(h)}
                />
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
