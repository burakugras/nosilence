// SPDX-License-Identifier: AGPL-3.0-only
import { useTranslation } from 'react-i18next'
import { SoundboardButton } from '../soundboard/SoundboardViews'
import { ClipButton } from '../voice/ClipButton'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { WatchButton } from '../watch/WatchButton'
import { canShareScreen } from '../voice/canShareScreen'
import { Icon } from '../ui/Icon'
import { navigate } from '../router'
import { callPage, endCall, useCall } from '../voice/call'
import { CALL_ENDED, connectionQuality, toggleMute, useCallState } from '../voice/callState'
import { dismissAwayNote, useMutedForAway } from '../voice/away'
import { toggleCamera, useCamera } from '../voice/camera'
import {
  changeQuality,
  toggleScreenShare,
  useCallPeople,
  useScreenShare,
  viewersOf,
  watchScreen,
} from '../voice/screenShare'
import type { OnlineMember } from '../gateway/types'
import {
  formatKeys,
  SHARE_LABEL,
  updateVoiceSettings,
  useVoiceSettings,
  type ShareQuality,
} from '../voice/settings'
import { shownName } from '../communities/channelName'
import { Popover } from '../ui/Popover'

/** A click keeps the bubble open this long (touch screens have no hover). */
const KEEP_OPEN_MS = 4000

/**
 * Above the user panel while in a call (ADR 0016): connected or not, where,
 * and Leave. Hovering, focusing or clicking "Voice connected" shows a short
 * bubble about the connection and the verification code.
 */
export function VoicePanel() {
  const { t } = useTranslation()
  const call = useCall()
  const state = useCallState()
  const settings = useVoiceSettings()
  const share = useScreenShare()
  const camera = useCamera()
  const mutedForAway = useMutedForAway()
  const awayAfter = settings.awayAfter
  const [liveAnchor, setLiveAnchor] = useState<HTMLElement | null>(null)
  const people = useCallPeople()
  const [bubble, setBubble] = useState<'hover' | 'pinned' | null>(null)
  const [info, setInfo] = useState<HTMLButtonElement | null>(null)

  useEffect(() => {
    if (bubble !== 'pinned') return
    const timer = window.setTimeout(() => setBubble(null), KEEP_OPEN_MS)
    // A click anywhere else or Escape closes it at once.
    const outside = (e: PointerEvent) => {
      if (!info?.contains(e.target as Node)) setBubble(null)
    }
    const escape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setBubble(null)
    }
    document.addEventListener('pointerdown', outside, true)
    document.addEventListener('keydown', escape)
    return () => {
      window.clearTimeout(timer)
      document.removeEventListener('pointerdown', outside, true)
      document.removeEventListener('keydown', escape)
    }
  }, [bubble, info])

  if (!call) return null
  const status = state.status
  const secured = status?.state === 'secured'
  const ended = status?.state === 'ended'
  const connected = secured && !state.lost
  const label = ended
    ? t('layout.callEnded')
    : connected
      ? t('layout.voiceConnected')
      : state.lost
        ? t('layout.reconnecting')
        : t('layout.connecting')

  const pushKeys = !ended && settings.mode === 'push' ? formatKeys(settings.pushKeys) : null

  return (
    <div className="voice-panel" role="region" aria-label={t('layout.voiceCall')}>
      {/* Above "Voice connected", the first thing seen in the panel. */}
      {mutedForAway && (
        <p className="away-note" role="status">
          <Icon name="moon" />
          <span>
            {t('voice.mutedWhileAway', { minutes: awayAfter })}{' '}
            <button type="button" className="link-button" onClick={toggleMute}>
              {t('voice.turnTheMicrophoneOn')}
            </button>
          </span>
          <button
            type="button"
            className="icon-button"
            aria-label={t('voice.dismiss')}
            title={t('voice.dismiss')}
            onClick={dismissAwayNote}
          >
            <Icon name="close" />
          </button>
        </p>
      )}
      <div className="voice-panel-text">
        <button
          ref={setInfo}
          type="button"
          className="info"
          aria-label={
            call.kind === 'channel'
              ? t('layout.openTheRoom', {
                  label,
                  name: shownName(call.channel.name),
                  communityName: call.communityName,
                })
              : t('layout.openTheCall', { label, name: call.name })
          }
          aria-describedby={bubble ? 'call-bubble' : undefined}
          onMouseEnter={() => setBubble((b) => b ?? 'hover')}
          onMouseLeave={() => setBubble((b) => (b === 'hover' ? null : b))}
          onFocus={() => setBubble((b) => b ?? 'hover')}
          onBlur={() => setBubble((b) => (b === 'hover' ? null : b))}
          // Away from the room it takes the user there (ADR 0082); in it, the
          // bubble stays open to read.
          onClick={() => {
            const room = callPage(call)
            if (window.location.pathname === room) setBubble('pinned')
            else navigate(room)
          }}
        >
          <span className={ended ? 'state failed' : connected ? 'state' : 'state pending'}>
            {connected && <Icon name="lock" />}
            <span className="state-text">{label}</span>
          </span>{' '}
          <span className="where">
            <span className="where-text">
              {call.kind === 'channel'
                ? `${shownName(call.channel.name)} / ${call.communityName}`
                : call.name}
            </span>
            {/* Push-to-talk: the keys as a key cap, green while held. */}
            {pushKeys && (
              <kbd
                className={state.talking ? 'ptt-key talking' : 'ptt-key'}
                title={state.talking ? t('layout.talking') : t('layout.holdToTalk', { pushKeys })}
              >
                {pushKeys}
              </kbd>
            )}
          </span>
        </button>
        {/* Screen readers hear the state change. */}
        <span className="visually-hidden" role="status">
          {label}
          {pushKeys &&
            (state.talking ? t('layout.talking2') : t('layout.holdToTalk2', { pushKeys }))}
          {share.sharing && t('layout.sharingYourScreen')}
          {camera.on && t('layout.cameraOn')}
        </span>
        {ended && status && <p className="problem">{CALL_ENDED[status.reason]}</p>}
        {state.micFailed && <p className="problem">{t('layout.theMicrophoneCouldNotBe')}</p>}
        {state.micLost && (
          <p className="problem" role="alert">
            {t('layout.microphoneLost')}
          </p>
        )}
        {share.problem && <p className="problem">{share.problem}</p>}
        {camera.problem && <p className="problem">{camera.problem}</p>}
      </div>
      {/* The last 30 seconds (ADR 0138), by the leave button: the row below is full. */}
      {secured && !ended && <ClipButton />}
      <button
        type="button"
        className="icon-button"
        aria-label={t('layout.leaveCall')}
        title={t('layout.leaveCall')}
        onClick={endCall}
      >
        <Icon name="leave" />
      </button>
      {/* Camera and screen on their own row, named (ADR 0044). */}
      {secured && (
        <div className="voice-panel-media">
          <button
            type="button"
            className={camera.on ? 'media-button active' : 'media-button'}
            aria-label={camera.on ? t('layout.turnOffCamera') : t('layout.turnOnCamera')}
            aria-pressed={camera.on}
            title={camera.on ? t('layout.turnOffCamera') : t('layout.turnOnCamera')}
            disabled={camera.busy}
            onClick={() => void toggleCamera()}
          >
            <Icon name={camera.on ? 'camera' : 'cameraOff'} />
            <span className="label">{t('layout.camera')}</span>
          </button>
          {share.sharing ? (
            // Live: opens the stream's own small panel.
            <button
              type="button"
              className="media-button live"
              aria-haspopup="dialog"
              aria-expanded={!!liveAnchor}
              aria-label={t('layout.yourStream', {
                title: SHARE_LABEL[settings.shareQuality].title,
              })}
              title={t('layout.yourStreamQualityViewersStop', {
                title: SHARE_LABEL[settings.shareQuality].title,
              })}
              onClick={(e) => setLiveAnchor(liveAnchor ? null : e.currentTarget)}
            >
              <span className="live-pill">{t('layout.live')}</span>
              <span className="label">{t('layout.screen')}</span>
            </button>
          ) : canShareScreen() ? (
            // Straight to the system's picker: what to share, at the last quality.
            <button
              type="button"
              className="media-button"
              aria-label={t('layout.shareYourScreen')}
              title={t('layout.shareYourScreen')}
              onClick={() => void toggleScreenShare()}
            >
              <Icon name="screen" />
              <span className="label">{t('layout.screen')}</span>
            </button>
          ) : null}
          <WatchButton />
          <SoundboardButton />
        </div>
      )}
      {bubble && info && !ended && <CallBubble anchor={info} />}
      {liveAnchor && share.sharing && (
        <Popover
          anchor={liveAnchor}
          side="above"
          label={t('layout.yourStream2')}
          className="menu live-menu"
          onClose={() => setLiveAnchor(null)}
        >
          <LiveMenu
            viewers={viewersOf(people, call.join.identity)}
            quality={settings.shareQuality}
            sound={share.sound}
            drawing={settings.streamDrawing}
            onSee={() => {
              setLiveAnchor(null)
              watchScreen(call.join.identity)
            }}
            onStop={() => {
              setLiveAnchor(null)
              void toggleScreenShare()
            }}
          />
        </Popover>
      )}
    </div>
  )
}

/**
 * The user's stream while live (ADR 0026): its quality, changed at once
 * without stopping it; whether its sound goes too (ADR 0126); who watches;
 * whether they may draw on it, the stream as they see it (ADR 0182); and Stop
 * sharing.
 */
function LiveMenu({
  viewers,
  quality,
  sound,
  drawing,
  onSee,
  onStop,
}: {
  viewers: OnlineMember[]
  quality: ShareQuality
  sound: boolean
  drawing: boolean
  onSee: () => void
  onStop: () => void
}) {
  const { t } = useTranslation()
  return (
    <>
      <p className="share-menu-title">{t('layout.yourStream2')}</p>
      <div role="radiogroup" aria-label={t('layout.quality')} className="quality-choices">
        {(Object.keys(SHARE_LABEL) as ShareQuality[]).map((q) => (
          <button
            key={q}
            type="button"
            role="radio"
            aria-checked={quality === q}
            onClick={() => void changeQuality(q)}
          >
            <strong>{SHARE_LABEL[q].title}</strong>
            <span>{SHARE_LABEL[q].detail}</span>
          </button>
        ))}
      </div>
      <p className="live-menu-viewers">
        <Icon name={sound ? 'speaker' : 'speakerOff'} />
        {sound ? t('layout.sharingTheSound') : t('layout.withoutSound')}
      </p>
      <p className="live-menu-viewers">
        <Icon name="eye" />
        {viewers.length === 0
          ? t('layout.noOneIsWatchingYet')
          : t('layout.watching', { names: viewers.map((v) => v.display_name).join(', ') })}
      </p>
      <label className="checkbox live-menu-drawing">
        <input
          type="checkbox"
          checked={drawing}
          onChange={(e) => updateVoiceSettings({ streamDrawing: e.target.checked })}
        />
        {t('layout.viewersMayDraw')}
      </label>
      <button type="button" onClick={onSee}>
        {t('layout.seeYourStream')}
      </button>
      <button type="button" className="danger-item" onClick={onStop}>
        {t('layout.stopSharing')}
      </button>
    </>
  )
}

function CallBubble({ anchor }: { anchor: HTMLElement }) {
  const { t } = useTranslation()
  const ref = useRef<HTMLDivElement>(null)
  const { status, rttMs, lossRate } = useCallState()
  const quality = connectionQuality(rttMs, lossRate)

  // Inside the channel column, its arrow pointing at "Voice connected".
  useLayoutEffect(() => {
    const el = ref.current
    const column = anchor.closest('.sidebar')?.getBoundingClientRect()
    if (!el || !column) return
    const r = anchor.getBoundingClientRect()
    el.style.left = `${column.left + 8}px`
    el.style.width = `${column.width - 16}px`
    el.style.setProperty('--arrow', `${r.left - column.left + 12}px`)
    el.style.top = `${r.top - el.offsetHeight - 10}px`
  })

  const bars = quality === 'poor' ? 1 : quality === 'fair' ? 2 : 3
  return (
    <div ref={ref} id="call-bubble" className="bubble" role="tooltip">
      <div className={`quality ${quality ?? 'good'}`}>
        <span className="bars" aria-hidden="true">
          {[6, 10, 14].map((h, i) => (
            <i key={h} style={{ height: h }} className={i < bars ? undefined : 'off'} />
          ))}
        </span>
        {quality === undefined
          ? t('layout.measuringTheConnection')
          : quality === 'good'
            ? t('layout.goodConnection')
            : quality === 'fair'
              ? t('layout.fairConnection')
              : t('layout.poorConnection')}
      </div>
      <dl>
        <dt>{t('layout.encryption')}</dt>
        <dd>{status?.state === 'secured' ? t('layout.endToEnd') : t('layout.settingUp')}</dd>
        <dt>{t('layout.roundTrip')}</dt>
        <dd>{rttMs === undefined ? '–' : t('layout.ms', { value: Math.round(rttMs) })}</dd>
        <dt>{t('layout.packetsLost')}</dt>
        <dd>{lossRate === undefined ? '–' : `${(lossRate * 100).toFixed(1)} %`}</dd>
        {status?.state === 'secured' && (
          <>
            <dt>{t('layout.holdingTheKey')}</dt>
            <dd>{status.members.length}</dd>
          </>
        )}
      </dl>
      {status?.state === 'secured' && (
        <div className="verify">
          {t('layout.verificationCodeTheSameFor')}
          <code className="verification-code">{status.code}</code>
        </div>
      )}
    </div>
  )
}
