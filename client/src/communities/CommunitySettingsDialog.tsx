// SPDX-License-Identifier: AGPL-3.0-only
import { useTranslation } from 'react-i18next'
import { AutoModerationSection } from '../automod/AutoModerationSection'
import { useState, type FormEvent } from 'react'
import {
  deleteCommunity,
  renameCommunity,
  leaveCommunity,
  setSoundEffects,
} from '../api/communities'
import { ColorSetting } from './ColorSetting'
import { PictureSetting } from './PictureSetting'
import { ToggleRow } from '../ui/ToggleRow'
import { ApiError } from '../api/http'
import { atOnce } from '../data/atOnce'
import { FormMessage } from '../components/Field'
import { navigate } from '../router'
import { closeDialog, openCommunitySettings } from '../settings/settingsDialog'
import { SettingsModal, type ModalSection } from '../ui/Modal'
import { useCommunity } from './communityContext'
import { roleLabel } from './roles'
import { refreshCommunities } from './communityList'
import { ChannelsSection } from './ChannelsSection'
import { EmojiSection } from './EmojiSection'
import { StickersSection } from './StickersSection'
import { SoundsSection } from '../soundboard/SoundsSection'
import { InvitesSection } from './InvitesSection'
import { WebhooksSection } from './WebhooksSection'
import { WelcomeSetting } from './WelcomeSetting'
import { MembersSection } from './MembersSection'
import { BansSection, ModerationLogSection } from './ModerationSections'
import { OwnershipSection } from './OwnershipSection'
import { StatsSection } from './stats/StatsSection'
import { ReportsSection } from '../reports/ReportsSection'
import { useOpenReports } from '../reports/reportCount'
import { confirmAction } from '../ui/confirm'

/**
 * Everything about running a community, out of the way of the chat (ADR
 * 0016). Sections depend on the role: channels and ownership for the owner,
 * members, reports, emoji, stickers, invites, webhooks, bans and the moderation log for
 * moderators too.
 */
export function CommunitySettingsDialog({ section }: { section: string }) {
  const { t } = useTranslation()
  const view = useCommunity()
  const { community, isOwner, canModerate } = view
  const waiting = useOpenReports(community.id, canModerate)

  const sections: ModalSection[] = [
    { id: 'overview', icon: 'home' as const, label: t('communities.overview') },
    ...(isOwner
      ? [{ id: 'channels', icon: 'hash' as const, label: t('communities.channels2') }]
      : []),
    ...(canModerate
      ? [{ id: 'members', icon: 'people' as const, label: t('communities.membersAndRoles') }]
      : []),
    ...(canModerate
      ? [
          {
            id: 'reports',
            icon: 'flag' as const,
            label: waiting > 0 ? t('communities.reports2', { waiting }) : t('communities.reports'),
          },
        ]
      : []),
    ...(canModerate
      ? [{ id: 'automod', icon: 'shield' as const, label: t('communities.autoModeration') }]
      : []),
    ...(canModerate
      ? [{ id: 'emoji', icon: 'smile' as const, label: t('communities.emoji') }]
      : []),
    ...(canModerate
      ? [{ id: 'stickers', icon: 'star' as const, label: t('communities.stickers') }]
      : []),
    ...(canModerate
      ? [{ id: 'sounds', icon: 'music' as const, label: t('communities.sounds') }]
      : []),
    ...(canModerate
      ? [{ id: 'invites', icon: 'invite' as const, label: t('communities.invites') }]
      : []),
    ...(canModerate ? [{ id: 'webhooks', icon: 'plug' as const, label: t('webhooks.title') }] : []),
    ...(canModerate ? [{ id: 'bans', icon: 'ban' as const, label: t('communities.bans') }] : []),
    ...(canModerate
      ? [{ id: 'moderation-log', icon: 'clock' as const, label: t('communities.moderationLog') }]
      : []),
    ...(isOwner ? [{ id: 'stats', icon: 'chart' as const, label: t('stats.title') }] : []),
    ...(isOwner
      ? [{ id: 'ownership', icon: 'crown' as const, label: t('communities.ownership') }]
      : []),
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
      {current === 'stats' && (
        <>
          <h2>{t('stats.title')}</h2>
          <StatsSection communityId={community.id} />
        </>
      )}
      {current === 'members' && (
        <>
          <h2>{t('communities.membersAndRoles')}</h2>
          <MembersSection
            communityId={community.id}
            currentUserId={view.currentUserId}
            myRole={view.myRole}
            online={view.online}
            refreshKey={view.membersKey}
          />
        </>
      )}
      {current === 'reports' && (
        <>
          <h2>{t('communities.reports')}</h2>
          <ReportsSection />
        </>
      )}
      {current === 'automod' && (
        <>
          <h2>{t('communities.autoModeration')}</h2>
          <AutoModerationSection />
        </>
      )}
      {current === 'bans' && (
        <>
          <h2>{t('communities.bans')}</h2>
          <BansSection communityId={community.id} />
        </>
      )}
      {current === 'moderation-log' && (
        <>
          <h2>{t('communities.moderationLog')}</h2>
          <ModerationLogSection communityId={community.id} />
        </>
      )}
      {current === 'emoji' && (
        <>
          <h2>{t('communities.emoji')}</h2>
          <EmojiSection communityId={community.id} />
        </>
      )}
      {current === 'stickers' && (
        <>
          <h2>{t('communities.stickers')}</h2>
          <StickersSection communityId={community.id} />
        </>
      )}
      {current === 'sounds' && (
        <>
          <h2>{t('communities.sounds')}</h2>
          <SoundsSection communityId={community.id} />
        </>
      )}
      {current === 'invites' && (
        <>
          <h2>{t('communities.invites')}</h2>
          <InvitesSection communityId={community.id} />
        </>
      )}
      {current === 'webhooks' && (
        <>
          <h2>{t('webhooks.title')}</h2>
          <WebhooksSection />
        </>
      )}
      {current === 'ownership' && (
        <>
          <h2>{t('communities.ownership')}</h2>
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
  const { t } = useTranslation()
  const { community, isOwner, myRole, channels } = useCommunity()
  const [error, setError] = useState<string>()

  async function leaveOrDelete() {
    const sure = await confirmAction(
      isOwner
        ? t('communities.deleteForEveryoneThisCannot', { name: community.name })
        : t('communities.leaveYouWillNeedA', { name: community.name }),
      isOwner ? t('communities.deleteCommunity') : t('communities.leaveCommunity'),
    )
    if (!sure) return
    try {
      await (isOwner ? deleteCommunity(community.id) : leaveCommunity(community.id))
      closeDialog()
      await refreshCommunities()
      navigate('/', { replace: true })
    } catch (e) {
      setError(e instanceof ApiError ? e.message : t('communities.somethingWentWrong'))
    }
  }

  return (
    <>
      <h2>{t('communities.overview')}</h2>
      {isOwner && <RenameCommunity id={community.id} name={community.name} />}
      {isOwner && <PictureSetting community={community} />}
      {isOwner && <ColorSetting id={community.id} color={community.color} />}
      {isOwner && <SoundEffectsSetting id={community.id} on={community.sound_effects !== false} />}
      {isOwner && (
        <WelcomeSetting
          // Saved elsewhere (another device): start again from what is stored.
          key={JSON.stringify([community.welcome, community.rules])}
          id={community.id}
          welcome={community.welcome}
          rules={community.rules}
        />
      )}
      <dl className="overview">
        {!isOwner && (
          <>
            <dt className="muted">{t('communities.name')}</dt>
            <dd>{community.name}</dd>
          </>
        )}
        <dt className="muted">{t('communities.yourRole')}</dt>
        <dd>{roleLabel(myRole)}</dd>
        <dt className="muted">{t('communities.channels2')}</dt>
        <dd>
          {t('communities.channelCounts', {
            text: channels.filter((c) => c.kind === 'text').length,
            voice: channels.filter((c) => c.kind === 'voice').length,
          })}
        </dd>
      </dl>
      <div className="danger-zone">
        <h3>{isOwner ? t('communities.deleteCommunity') : t('communities.leaveCommunity')}</h3>
        <p className="muted">
          {isOwner
            ? t('communities.everyoneLosesTheCommunityAnd')
            : t('communities.youWillNeedANew')}
        </p>
        <button type="button" className="danger" onClick={() => void leaveOrDelete()}>
          {isOwner ? t('communities.deleteThisCommunity') : t('communities.leaveThisCommunity')}
        </button>
        <FormMessage text={error} />
      </div>
    </>
  )
}

/** The owner turns sound effects in the community's calls on or off (ADR 0052). */
function SoundEffectsSetting({ id, on }: { id: string; on: boolean }) {
  const { t } = useTranslation()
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
    setError(undefined)
    try {
      await atOnce(`sound-effects:${id}`, {
        from: value,
        to: next,
        show: setPending,
        save: () => setSoundEffects(id, next),
      })
    } catch {
      setError(t('communities.couldNotChangeItTry'))
    }
  }

  return (
    <div className="sound-effects-setting">
      <ToggleRow
        label={t('communities.soundEffectsInCalls')}
        hint={t('communities.membersCanPlayShortSounds')}
        checked={value}
        onChange={(on) => void change(on)}
      />
      <FormMessage text={error} />
    </div>
  )
}

/** The owner renames the community; every member sees the new name at once. */
function RenameCommunity({ id, name }: { id: string; name: string }) {
  const { t } = useTranslation()
  const [value, setValue] = useState(name)
  // Renamed on another device: a name not touched here follows, or Save would
  // bring the old one back (ADR 0215).
  const [seen, setSeen] = useState(name)
  if (seen !== name) {
    setSeen(name)
    if (value === seen) setValue(name)
  }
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
      setMessage(
        e instanceof ApiError ? (e.field('name') ?? e.message) : t('communities.couldNotRename'),
      )
    } finally {
      setSaving(false)
    }
  }

  return (
    <form className="rename-community" onSubmit={(e) => void save(e)}>
      <label htmlFor="community-name" className="rename-label">
        {t('communities.communityName')}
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
          {t('communities.save')}
        </button>
      </div>
      <p id="rename-community-hint" className="muted">
        {t('communities.everyMemberSeesTheNew')}
      </p>
      <FormMessage text={message} />
    </form>
  )
}
