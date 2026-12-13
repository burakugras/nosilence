// SPDX-License-Identifier: AGPL-3.0-only
import { SoundboardButton } from '../soundboard/SoundboardViews'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Icon } from '../ui/Icon'
import { navigate } from '../router'
import { endCall, useCall } from '../voice/call'
import { CALL_ENDED, connectionQuality, useCallState } from '../voice/callState'
import { toggleCamera, useCamera } from '../voice/camera'
import {
  changeQuality,
  toggleScreenShare,
  useCallPeople,
  useScreenShare,
  viewersOf,
} from '../voice/screenShare'
import type { OnlineMember } from '../gateway/types'
import { formatKeys, SHARE_LABEL, useVoiceSettings, type ShareQuality } from '../voice/settings'
import { Popover } from '../ui/Popover'

/** A click keeps the bubble open this long (touch screens have no hover). */
const KEEP_OPEN_MS = 4000

/**
 * Above the user panel while in a call (ADR 0016): connected or not, where,
 * and Leave. Hovering, focusing or clicking "Voice connected" shows a short
 * bubble about the connection and the verification code.
 */
export function VoicePanel() {
  const call = useCall()
  const state = useCallState()
  const settings = useVoiceSettings()
  const share = useScreenShare()
  const camera = useCamera()
  const [liveAnchor, setLiveAnchor] = useState<HTMLElement | null>(null)
  const people = useCallPeople()
  const [bubble, setBubble] = useState<'hover' | 'pinned' | null>(null)
  const [info, setInfo] = useState<HTMLButtonElement | null>(null)

  useEffect(() => {
    if (bubble !== 'pinned') return
    const timer = window.setTimeout(() => setBubble(null), KEEP_OPEN_MS)
    return () => window.clearTimeout(timer)
  }, [bubble])

  if (!call) return null
  const status = state.status
  const secured = status?.state === 'secured'
  const ended = status?.state === 'ended'
  const label = ended ? 'Call ended' : secured ? 'Voice connected' : 'Connecting…'

  const pushKeys = !ended && settings.mode === 'push' ? formatKeys(settings.pushKeys) : null

  return (
    <div className="voice-panel" role="region" aria-label="Voice call">
      <div className="voice-panel-text">
        <button
          ref={setInfo}
          type="button"
          className="info"
          aria-label={`${label}: ${call.channel.name} / ${call.communityName}. Open the room`}
          aria-describedby={bubble ? 'call-bubble' : undefined}
          onMouseEnter={() => setBubble((b) => b ?? 'hover')}
          onMouseLeave={() => setBubble((b) => (b === 'hover' ? null : b))}
          onFocus={() => setBubble((b) => b ?? 'hover')}
          onBlur={() => setBubble((b) => (b === 'hover' ? null : b))}
          // Away from the room it takes the user there (ADR 0082); in it, the
          // bubble stays open to read.
          onClick={() => {
            const room = `/c/${call.communityId}/${call.channel.id}`
            if (window.location.pathname === room) setBubble('pinned')
            else navigate(room)
          }}
        >
          <span className={ended ? 'state failed' : secured ? 'state' : 'state pending'}>
            {secured && <Icon name="lock" />}
            <span className="state-text">{label}</span>
          </span>
          <span className="where">
            <span className="where-text">
              {call.channel.name} / {call.communityName}
            </span>
            {/* Push-to-talk: the keys as a key cap, green while held. */}
            {pushKeys && (
              <kbd
                className={state.talking ? 'ptt-key talking' : 'ptt-key'}
                title={state.talking ? 'Talking' : `Hold ${pushKeys} to talk`}
              >
                {pushKeys}
              </kbd>
            )}
          </span>
        </button>
        {/* Screen readers hear the state change. */}
        <span className="visually-hidden" role="status">
          {label}
          {pushKeys && (state.talking ? ', talking' : `, hold ${pushKeys} to talk`)}
          {share.sharing && ', sharing your screen'}
          {camera.on && ', camera on'}
        </span>
        {ended && status && <p className="problem">{CALL_ENDED[status.reason]}</p>}
        {state.micFailed && (
          <p className="problem">The microphone could not be opened. Check the permission.</p>
        )}
        {share.problem && <p className="problem">{share.problem}</p>}
        {camera.problem && <p className="problem">{camera.problem}</p>}
      </div>
      <button
        type="button"
        className="icon-button"
        aria-label="Leave call"
        title="Leave call"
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
            aria-label={camera.on ? 'Turn off camera' : 'Turn on camera'}
            aria-pressed={camera.on}
            title={camera.on ? 'Turn off camera' : 'Turn on camera'}
            disabled={camera.busy}
            onClick={() => void toggleCamera()}
          >
            <Icon name={camera.on ? 'camera' : 'cameraOff'} />
            Camera
          </button>
          {share.sharing ? (
            // Live: opens the stream's own small panel.
            <button
              type="button"
              className="media-button live"
              aria-haspopup="dialog"
              aria-expanded={!!liveAnchor}
              aria-label={`Your stream, ${SHARE_LABEL[settings.shareQuality].title}`}
              title={`Your stream (${SHARE_LABEL[settings.shareQuality].title}): quality, viewers, stop`}
              onClick={(e) => setLiveAnchor(liveAnchor ? null : e.currentTarget)}
            >
              <span className="live-pill">LIVE</span>
              Screen
            </button>
          ) : (
            // Straight to the system's picker: what to share, at the last quality.
            <button
              type="button"
              className="media-button"
              aria-label="Share your screen"
              title="Share your screen"
              onClick={() => void toggleScreenShare()}
            >
              <Icon name="screen" />
              Screen
            </button>
          )}
          <SoundboardButton />
        </div>
      )}
      {bubble && info && !ended && <CallBubble anchor={info} />}
      {liveAnchor && share.sharing && (
        <Popover
          anchor={liveAnchor}
          side="above"
          label="Your stream"
          className="menu live-menu"
          onClose={() => setLiveAnchor(null)}
        >
          <LiveMenu
            viewers={viewersOf(people, call.join.identity)}
            quality={settings.shareQuality}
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
 * without stopping it; who watches; and Stop sharing.
 */
function LiveMenu({
  viewers,
  quality,
  onStop,
}: {
  viewers: OnlineMember[]
  quality: ShareQuality
  onStop: () => void
}) {
  return (
    <>
      <p className="share-menu-title">Your stream</p>
      <div role="radiogroup" aria-label="Quality" className="quality-choices">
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
        <Icon name="eye" />
        {viewers.length === 0
          ? 'No one is watching yet'
          : `Watching: ${viewers.map((v) => v.display_name).join(', ')}`}
      </p>
      <button type="button" className="danger-item" onClick={onStop}>
        Stop sharing
      </button>
    </>
  )
}

function CallBubble({ anchor }: { anchor: HTMLElement }) {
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
          ? 'Measuring the connection…'
          : quality === 'good'
            ? 'Good connection'
            : quality === 'fair'
              ? 'Fair connection'
              : 'Poor connection'}
      </div>
      <dl>
        <dt>Encryption</dt>
        <dd>{status?.state === 'secured' ? 'End to end' : 'Setting up…'}</dd>
        <dt>Round trip</dt>
        <dd>{rttMs === undefined ? '–' : `${Math.round(rttMs)} ms`}</dd>
        <dt>Packets lost</dt>
        <dd>{lossRate === undefined ? '–' : `${(lossRate * 100).toFixed(1)} %`}</dd>
        {status?.state === 'secured' && (
          <>
            <dt>Holding the key</dt>
            <dd>{status.members.length}</dd>
          </>
        )}
      </dl>
      {status?.state === 'secured' && (
        <div className="verify">
          Verification code: the same for everyone in the call, or someone else is listening.
          <code className="verification-code">{status.code}</code>
        </div>
      )}
    </div>
  )
}
