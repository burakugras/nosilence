// SPDX-License-Identifier: AGPL-3.0-only
import { useTranslation } from 'react-i18next'
import { useRef, useState } from 'react'
import type { AttachmentMeta } from '../attachments/files'
import { open as openAttachment } from '../attachments/files'
import { Icon } from '../ui/Icon'
import { useCall } from '../voice/call'
import { useCallState } from '../voice/callState'
import { videoLength } from './video'
import { amHost, openWatch, startWatch, useWatch } from './watchTogether'

/**
 * The voice panel's "Video" (ADR 0127): with nothing playing, it picks a
 * video on this device and plays it for the call; while one plays, it shows
 * the video again.
 */
export function WatchButton() {
  const { t } = useTranslation()
  const watch = useWatch()
  const input = useRef<HTMLInputElement>(null)
  const [problem, setProblem] = useState(false)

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

  const playing = !!watch.session
  const label = playing ? t('watch.openTheVideo') : t('watch.watchVideoTogether')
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
        title={problem ? t('watch.cannotPlay') : label}
        onClick={() => (playing ? openWatch(true) : input.current?.click())}
      >
        <Icon name="play" />
      </button>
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
  const [state, setState] = useState<'idle' | 'busy' | 'failed'>('idle')
  if (!call || !secured || !meta.url) return null
  const other = watch.session && !amHost() ? watch.session.hostName : null
  return (
    <button
      type="button"
      className="link-button watch-sent"
      disabled={state === 'busy' || !!other}
      title={other ? t('watch.alreadyPlaying', { name: other }) : undefined}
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
