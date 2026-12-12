// SPDX-License-Identifier: AGPL-3.0-only
import { AutoModerationSection } from '../automod/AutoModerationSection'
import { useState, type FormEvent } from 'react'
import {
  deleteCommunity,
  renameCommunity,
  leaveCommunity,
  setSoundEffects,
} from '../api/communities'
import { ColorSetting } from './ColorSetting'
import { ApiError } from '../api/http'
import { FormMessage } from '../components/Field'
import { navigate } from '../router'
import { closeDialog, openCommunitySettings } from '../settings/settingsDialog'
import { SettingsModal, type ModalSection } from '../ui/Modal'
import { useCommunity } from './communityContext'
import { ROLE_LABEL } from './roles'
import { refreshCommunities } from './communityList'
import { ChannelsSection } from './ChannelsSection'
import { EmojiSection } from './EmojiSection'
import { StickersSection } from './StickersSection'
import { SoundsSection } from '../soundboard/SoundsSection'
import { InvitesSection } from './InvitesSection'
import { MembersSection } from './MembersSection'
import { BansSection, ModerationLogSection } from './ModerationSections'
import { OwnershipSection } from './OwnershipSection'
import { ReportsSection } from '../reports/ReportsSection'
import { useOpenReports } from '../reports/reportCount'

/**
 * Everything about running a community, out of the way of the chat (ADR
 * 0016). Sections depend on the role: channels and ownership for the owner,
 * members, reports, emoji, stickers, invites, bans and the moderation log for moderators too.
 */
export function CommunitySettingsDialog({ section }: { section: string }) {
  const view = useCommunity()
  const { community, isOwner, canModerate } = view
  const waiting = useOpenReports(community.id, canModerate)

  const sections: ModalSection[] = [
    { id: 'overview', label: 'Overview' },
    ...(isOwner ? [{ id: 'channels', label: 'Channels' }] : []),
    ...(canModerate ? [{ id: 'members', label: 'Members and roles' }] : []),
    ...(canModerate
      ? [{ id: 'reports', label: waiting > 0 ? `Reports (${waiting})` : 'Reports' }]
      : []),
    ...(canModerate ? [{ id: 'automod', label: 'Auto moderation' }] : []),
    ...(canModerate ? [{ id: 'emoji', label: 'Emoji' }] : []),
    ...(canModerate ? [{ id: 'stickers', label: 'Stickers' }] : []),
    ...(canModerate ? [{ id: 'sounds', label: 'Sounds' }] : []),
    ...(canModerate ? [{ id: 'invites', label: 'Invites' }] : []),
    ...(canModerate ? [{ id: 'bans', label: 'Bans' }] : []),
    ...(canModerate ? [{ id: 'moderation-log', label: 'Moderation log' }] : []),
    ...(isOwner ? [{ id: 'ownership', label: 'Ownership' }] : []),
  ]
  const current = sections.some((s) => s.id === section) ? section : 'overview'

  return (
    <SettingsModal
      title={community.name}
      sections={sections}
      current={current}
      onSection={(id) => openCommunitySettings(community.id, id)}
      onClose={closeDialog}
    >
      {current === 'overview' && <Overview />}
      {current === 'channels' && <ChannelsSection />}
      {current === 'members' && (
        <>
          <h2>Members and roles</h2>
          <MembersSection
            communityId={community.id}
            currentUserId={view.currentUserId}
            myRole={view.myRole}
            online={view.online}
            refreshKey={view.members.length}
          />
        </>
      )}
      {current === 'reports' && (
        <>
          <h2>Reports</h2>
          <ReportsSection />
        </>
      )}
      {current === 'automod' && (
        <>
          <h2>Auto moderation</h2>
          <AutoModerationSection />
        </>
      )}
      {current === 'bans' && (
        <>
          <h2>Bans</h2>
          <BansSection communityId={community.id} />
        </>
      )}
      {current === 'moderation-log' && (
        <>
          <h2>Moderation log</h2>
          <ModerationLogSection communityId={community.id} />
        </>
      )}
      {current === 'emoji' && (
        <>
          <h2>Emoji</h2>
          <EmojiSection communityId={community.id} />
        </>
      )}
      {current === 'stickers' && (
        <>
          <h2>Stickers</h2>
          <StickersSection communityId={community.id} />
        </>
      )}
      {current === 'sounds' && (
        <>
          <h2>Sounds</h2>
          <SoundsSection communityId={community.id} />
        </>
      )}
      {current === 'invites' && (
        <>
          <h2>Invites</h2>
          <InvitesSection communityId={community.id} />
        </>
      )}
      {current === 'ownership' && (
        <>
          <h2>Ownership</h2>
          <OwnershipSection
            part="handover"
            community={community}
            myRole={view.myRole}
            currentUserId={view.currentUserId}
            members={view.members}
            refreshKey={view.ownershipKey}
            onBecameOwner={view.reload}
          />
        </>
      )}
    </SettingsModal>
  )
}

function Overview() {
  const { community, isOwner, myRole, channels } = useCommunity()
  const [error, setError] = useState<string>()

  async function leaveOrDelete() {
    const sure = window.confirm(
      isOwner
        ? `Delete "${community.name}" for everyone? This cannot be undone.`
        : `Leave "${community.name}"? You will need a new invite to come back.`,
    )
    if (!sure) return
    try {
      await (isOwner ? deleteCommunity(community.id) : leaveCommunity(community.id))
      closeDialog()
      await refreshCommunities()
      navigate('/', { replace: true })
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Something went wrong.')
    }
  }

  return (
    <>
      <h2>Overview</h2>
      {isOwner && <RenameCommunity id={community.id} name={community.name} />}
      {isOwner && <ColorSetting id={community.id} color={community.color} />}
      {isOwner && <SoundEffectsSetting id={community.id} on={community.sound_effects !== false} />}
      <dl className="overview">
        {!isOwner && (
          <>
            <dt className="muted">Name</dt>
            <dd>{community.name}</dd>
          </>
        )}
        <dt className="muted">Your role</dt>
        <dd>{ROLE_LABEL[myRole]}</dd>
        <dt className="muted">Channels</dt>
        <dd>
          {channels.filter((c) => c.kind === 'text').length} text,{' '}
          {channels.filter((c) => c.kind === 'voice').length} voice
        </dd>
      </dl>
      <div className="danger-zone">
        <h3>{isOwner ? 'Delete community' : 'Leave community'}</h3>
        <p className="muted">
          {isOwner
            ? 'Everyone loses the community and all its messages. To keep it going, hand it over instead (Ownership).'
            : 'You will need a new invite to come back.'}
        </p>
        <button type="button" className="danger" onClick={() => void leaveOrDelete()}>
          {isOwner ? 'Delete this community' : 'Leave this community'}
        </button>
        <FormMessage text={error} />
      </div>
    </>
  )
}

/** The owner turns sound effects in the community's calls on or off (ADR 0052). */
function SoundEffectsSetting({ id, on }: { id: string; on: boolean }) {
  // The choice shows at once; the community's details catch up.
  const [pending, setPending] = useState<boolean>()
  const [error, setError] = useState<string>()
  // A new value from the server (this change, or another device's) wins.
  const [seen, setSeen] = useState(on)
  if (seen !== on) {
    setSeen(on)
    setPending(undefined)
  }
  const value = pending ?? on

  async function change(next: boolean) {
    setPending(next)
    setError(undefined)
    try {
      await setSoundEffects(id, next)
    } catch {
      setPending(undefined)
      setError('Could not change it. Try again.')
    }
  }

  return (
    <div className="sound-effects-setting">
      <label className="checkbox">
        <input type="checkbox" checked={value} onChange={(e) => void change(e.target.checked)} />
        Sound effects in calls
      </label>
      <p className="muted">
        Members can play short sounds for everyone in a call. Each person can still turn them off
        for themselves.
      </p>
      <FormMessage text={error} />
    </div>
  )
}

/** The owner renames the community; every member sees the new name at once. */
function RenameCommunity({ id, name }: { id: string; name: string }) {
  const [value, setValue] = useState(name)
  const [message, setMessage] = useState<string>()
  const [saving, setSaving] = useState(false)
  const next = value.trim()

  async function save(event: FormEvent) {
    event.preventDefault()
    setMessage(undefined)
    setSaving(true)
    try {
      await renameCommunity(id, next)
    } catch (e) {
      setMessage(e instanceof ApiError ? (e.field('name') ?? e.message) : 'Could not rename.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <form className="rename-community" onSubmit={(e) => void save(e)}>
      <label htmlFor="community-name" className="rename-label">
        Community name
      </label>
      <div className="rename-row">
        <input
          id="community-name"
          value={value}
          maxLength={50}
          onChange={(e) => setValue(e.target.value)}
          aria-describedby="rename-community-hint"
        />
        <button type="submit" disabled={saving || next === '' || next === name}>
          Save
        </button>
      </div>
      <p id="rename-community-hint" className="muted">
        Every member sees the new name at once.
      </p>
      <FormMessage text={message} />
    </form>
  )
}
