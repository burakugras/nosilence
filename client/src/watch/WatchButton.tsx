// SPDX-License-Identifier: AGPL-3.0-only
import { useTranslation } from 'react-i18next'
import { useRef, useState } from 'react'
import type { AttachmentMeta } from '../attachments/files'
import { open as openAttachment } from '../attachments/files'
import { Icon } from '../ui/Icon'
import { Popover } from '../ui/Popover'
import { navigate } from '../router'
import { callPage, getCall, useCall } from '../voice/call'
import { useCallState } from '../voice/callState'
import { useScreenShare } from '../voice/screenShare'
import { videoLength } from './video'
import { amHost, openWatch, startWatch, stopWatch, useWatch } from './watchTogether'
import { hideBoard, openBoard, useBoard } from '../board/board'
import { parseYouTube, youTubeAllowed } from './youtube'

/**
 * The voice panel's play button (ADR 0127, 0128, 0133): with nothing going
 * on, a small menu: a video file on this device, a YouTube link, or the
 * whiteboard. While a video plays, its host stops it there or starts another;
 * for the others, and for the board, it shows and hides it (ADR 0179).
 */
export function WatchButton() {
  const { t } = useTranslation()
  const watch = useWatch()
  const input = useRef<HTMLInputElement>(null)
  const [problem, setProblem] = useState(false)
  const [anchor, setAnchor] = useState<HTMLElement | null>(null)

  async function chose(file: File) {
    setProblem(false)
    const src = URL.createObjectURL(file)
    try {
      const duration = await videoLength(src)
      if (!startWatch({ kind: 'file', name: file.name, size: file.size, duration }, src, true)) {
        URL.revokeObjectURL(src)
      }
    } catch {
      URL.revokeObjectURL(src)
      setProblem(true)
    }
  }

  const { board, open: boardOpen } = useBoard()
  const { watching } = useScreenShare()
  const hosting = !!watch.session && amHost()
  const playing = !!watch.session || !!board
  // Something of someone else's, or the board: shown and hidden from here.
  const switches = playing && !hosting
  const shown = !watching && (watch.session ? watch.open : boardOpen)
  const label = !switches
    ? t('watch.watchVideoTogether')
    : watch.session
      ? shown
        ? t('watch.hide')
        : t('watch.openTheVideo')
      : shown
        ? t('board.hide')
        : t('board.showIt')
  const toggle = () => {
    if (watch.session) openWatch(!shown)
    else if (shown) hideBoard()
    else openBoard()
  }
  return (
    <>
      <input
        ref={input}
        type="file"
        accept="video/*"
        hidden
        data-testid="watch-file"
        onChange={(e) => {
          const file = e.target.files?.[0]
          e.target.value = ''
          if (file) void chose(file)
        }}
      />
      <button
        type="button"
        className={playing ? 'media-button icon-only active' : 'media-button icon-only'}
        aria-label={label}
        aria-haspopup={switches ? undefined : 'dialog'}
        aria-expanded={switches ? undefined : !!anchor}
        title={problem ? t('watch.cannotPlay') : label}
        onClick={(e) => (switches ? toggle() : setAnchor(anchor ? null : e.currentTarget))}
      >
        <Icon name="play" />
      </button>
      {anchor && !switches && (
        <Popover
          anchor={anchor}
          side="above"
          label={t('watch.watchVideoTogether')}
          className="menu watch-menu"
          onClose={() => setAnchor(null)}
        >
          <WatchMenu
            hosting={hosting}
            onFile={() => {
              setAnchor(null)
              input.current?.click()
            }}
            onDone={() => setAnchor(null)}
          />
        </Popover>
      )}
    </>
  )
}

/** A video file, or a YouTube link pasted and played. */
function WatchMenu({
  hosting,
  onFile,
  onDone,
}: {
  hosting: boolean
  onFile: () => void
  onDone: () => void
}) {
  const { t } = useTranslation()
  const [link, setLink] = useState('')
  const [wrong, setWrong] = useState(false)
  return (
    <>
      <p className="share-menu-title">{t('watch.watchVideoTogether')}</p>
      {hosting && (
        <>
          <button
            type="button"
            className="watch-menu-item danger-item"
            onClick={() => {
              stopWatch()
              onDone()
            }}
          >
            <strong>{t('watch.stopForEveryone')}</strong>
          </button>
          <hr />
        </>
      )}
      <button type="button" className="watch-menu-item" onClick={onFile}>
        <strong>{t('watch.videoFile')}</strong>
        <span>{t('watch.videoFileHint')}</span>
      </button>
      <hr />
      <form
        className="watch-link"
        onSubmit={(e) => {
          e.preventDefault()
          const video = parseYouTube(link)
          if (!video) return setWrong(true)
          startWatch(
            { kind: 'youtube', id: video.id },
            youTubeAllowed() ? 'youtube' : '',
            false,
            video.start,
          )
          onDone()
        }}
      >
        <label htmlFor="watch-link">
          <strong>{t('watch.youTubeLink')}</strong>
          <span>{t('watch.youTubeLinkHint')}</span>
        </label>
        <div className="watch-link-row">
          <input
            id="watch-link"
            type="url"
            value={link}
            placeholder="https://youtu.be/…"
            aria-invalid={wrong || undefined}
            aria-describedby={wrong ? 'watch-link-problem' : undefined}
            onChange={(e) => {
              setLink(e.target.value)
              setWrong(false)
            }}
          />
          <button type="submit" className="primary" disabled={!link.trim()}>
            {t('watch.play')}
          </button>
        </div>
        {wrong && (
          <p id="watch-link-problem" className="problem" role="alert">
            {t('watch.notAYouTubeLink')}
          </p>
        )}
      </form>
      {!hosting && (
        <>
          <hr />
          <button
            type="button"
            className="watch-menu-item"
            onClick={() => {
              openBoard()
              // To draw, not to look at in a corner (ADR 0163).
              const call = getCall()
              if (call) navigate(callPage(call))
              onDone()
            }}
          >
            <strong>{t('board.menuItem')}</strong>
            <span>{t('board.menuHint')}</span>
          </button>
        </>
      )}
    </>
  )
}

/**
 * "Watch together" on a sent video (ADR 0127), while the user is in a call
 * and nothing else plays there: the video opens and plays for the call.
 */
export function WatchSentButton({ meta }: { meta: AttachmentMeta }) {
  const { t } = useTranslation()
  const call = useCall()
  const secured = useCallState().status?.state === 'secured'
  const watch = useWatch()
  const board = useBoard().board
  const [state, setState] = useState<'idle' | 'busy' | 'failed'>('idle')
  if (!call || !secured || !meta.url) return null
  const other = watch.session && !amHost() ? watch.session.hostName : null
  return (
    <button
      type="button"
      className="link-button watch-sent"
      disabled={state === 'busy' || !!other || !!board}
      title={
        other
          ? t('watch.alreadyPlaying', { name: other })
          : board
            ? t('board.whiteboardIsOpen')
            : undefined
      }
      onClick={async () => {
        setState('busy')
        try {
          startWatch({ kind: 'attachment', meta }, await openAttachment(meta), false)
          setState('idle')
        } catch {
          setState('failed')
        }
      }}
    >
      <Icon name="play" />
      {state === 'busy'
        ? t('watch.opening')
        : state === 'failed'
          ? t('watch.couldNotOpen')
          : t('watch.watchTogether')}
    </button>
  )
}
