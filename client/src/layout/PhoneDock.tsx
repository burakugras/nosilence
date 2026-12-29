// SPDX-License-Identifier: AGPL-3.0-only
import { useTranslation } from 'react-i18next'
import { useCommunityList } from '../communities/communityList'
import { setCreateJoinOpen } from '../communities/createJoinStore'
import { Link } from '../components/Link'
import { useInboxCount } from '../inbox/inboxStore'
import { communityLevel, useLevels } from '../notifications/levels'
import { totalUnread, useConversations } from '../social/conversationsStore'
import { useFriendRequests } from '../social/friendsStore'
import { navigate } from '../router'
import { Icon, type IconName } from '../ui/Icon'
import { callPage, endCall, useCall } from '../voice/call'
import { toggleMute, useCallState, useControls } from '../voice/callState'
import { shownName } from '../communities/channelName'
import { communityList, HOME_LIST, lastCommunity, type PhoneView } from './phoneView'

/**
 * The foot of a phone's screen (ADR 0164): the call the user is in, on every
 * page but its own ("You" has the whole voice panel), and the four tabs, on every page but a chat.
 */
export function PhoneDock({
  path,
  view,
  chat,
}: {
  path: string
  view: PhoneView | undefined
  chat: boolean
}) {
  return (
    <div className="phone-dock">
      {view !== 'you' && <CallBar path={path} covered={view !== undefined} />}
      {!chat && <Tabs path={path} view={view} />}
    </div>
  )
}

function Tabs({ path, view }: { path: string; view: PhoneView | undefined }) {
  const { t } = useTranslation()
  useLevels()
  const communities = useCommunityList()
  const home = totalUnread(useConversations()) + useFriendRequests()
  const inbox = useInboxCount()
  const mentions = communities?.reduce((n, c) => n + (c.mentions ?? 0), 0) ?? 0
  const unread = !!communities?.some((c) => (c.unread ?? 0) > 0 && communityLevel(c.id) !== 'none')
  const community = lastCommunity((communities ?? []).map((c) => c.id))
  const current =
    view === 'inbox' || view === 'you' ? view : path.startsWith('/c/') ? 'communities' : 'home'

  const tab = (
    id: typeof current,
    icon: IconName,
    to: string | undefined,
    count = 0,
    news = false,
  ) => {
    const name = t(`phone.${id}`)
    const inside = (
      <>
        <span className={news && !count ? 'phone-tab-icon has-news' : 'phone-tab-icon'}>
          <Icon name={icon} />
          {count > 0 && (
            <span className="icon-badge" aria-hidden="true">
              {count > 99 ? '99+' : count}
            </span>
          )}
        </span>
        <span>{name}</span>
        {count > 0 && <span className="visually-hidden">{t('phone.unread', { count })}</span>}
        {news && !count && <span className="visually-hidden">{t('phone.news')}</span>}
      </>
    )
    return to ? (
      <Link className="phone-tab" to={to} aria-current={current === id ? 'page' : undefined}>
        {inside}
      </Link>
    ) : (
      <button type="button" className="phone-tab" onClick={() => setCreateJoinOpen(true)}>
        {inside}
      </button>
    )
  }

  return (
    <nav className="phone-tabs" aria-label={t('phone.tabs')}>
      {tab('home', 'home', HOME_LIST, home)}
      {tab(
        'communities',
        'people',
        community ? communityList(community) : undefined,
        mentions,
        unread,
      )}
      {tab('inbox', 'at', '/?view=inbox', inbox)}
      {tab('you', 'you', '/?view=you')}
    </nav>
  )
}

/** One line: where the call is (back to it), the microphone, and leaving. */
function CallBar({ path, covered }: { path: string; covered: boolean }) {
  const { t } = useTranslation()
  const call = useCall()
  const { status, lost } = useCallState()
  const { muted } = useControls()
  // Its own page has the call's controls.
  if (!call || (!covered && path === callPage(call))) return null
  const label =
    status?.state === 'ended'
      ? t('layout.callEnded')
      : lost
        ? t('layout.reconnecting')
        : status?.state === 'secured'
          ? t('layout.voiceConnected')
          : t('layout.connecting')
  return (
    <div className="phone-call" role="region" aria-label={t('phone.call')}>
      <button type="button" className="phone-call-place" onClick={() => navigate(callPage(call))}>
        <Icon name="speaker" />
        <span>
          <strong>{label}</strong>
          <span>{call.kind === 'channel' ? shownName(call.channel.name) : call.name}</span>
        </span>
      </button>
      <button
        type="button"
        className={muted ? 'icon-button off' : 'icon-button'}
        aria-label={t('layout.mute')}
        aria-pressed={muted}
        onClick={toggleMute}
      >
        <Icon name={muted ? 'micOff' : 'mic'} />
      </button>
      <button
        type="button"
        className="icon-button"
        aria-label={t('layout.leaveCall')}
        onClick={endCall}
      >
        <Icon name="leave" />
      </button>
    </div>
  )
}
