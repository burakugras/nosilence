// SPDX-License-Identifier: AGPL-3.0-only
import { useTranslation } from 'react-i18next'
import { useRef } from 'react'
import { createPortal } from 'react-dom'
import { Icon } from '../ui/Icon'
import { unfocusCamera, useCamera, useCameraVideos } from './camera'
import { CameraVideo } from './CameraVideo'
import { useCallPeople, useScreenShare, useStreamSlot } from './screenShare'
import { resizeStage, useStageShare } from './stage'

/**
 * Someone's camera video large over the main column (ADR 0044), where a
 * watched screen goes (a screen being watched comes first). The chat stays
 * below; the same bar shares the column between them. Shown large, the video
 * is received at its top layer (720p); on the cards only the smallest.
 */
export function CameraStage({ selfId }: { selfId: string }) {
  const { t } = useTranslation()
  const { focused } = useCamera()
  const { watching } = useScreenShare()
  const videos = useCameraVideos()
  const people = useCallPeople()
  const slot = useStreamSlot()
  const box = useRef<HTMLElement>(null)
  useStageShare(slot)

  const track = focused ? videos[focused] : undefined
  if (!focused || watching || !slot || !track) return null
  const self = focused === selfId
  const name = self
    ? t('voice.you')
    : (people.find((p) => p.id === focused)?.display_name ?? t('voice.someone'))
  return createPortal(
    <section
      className="stream-view camera-stage"
      aria-label={self ? t('voice.yourCamera') : t('voice.sCamera', { name })}
      ref={box}
    >
      <header className="stream-view-header">
        <Icon name="camera" />
        <strong>{self ? t('voice.yourCamera') : t('voice.sCamera', { name })}</strong>
        <button
          type="button"
          className="icon-button"
          aria-label={t('voice.fullScreen')}
          title={t('voice.fullScreen')}
          onClick={() => void box.current?.requestFullscreen?.().catch(() => {})}
        >
          <Icon name="fullscreen" />
        </button>
        <button
          type="button"
          className="icon-button"
          aria-label={t('voice.closeTheLargeVideo')}
          title={t('voice.close')}
          onClick={unfocusCamera}
        >
          <Icon name="close" />
        </button>
      </header>
      <CameraVideo track={track} mirrored={self} className="stream-video" />
      <div
        className="stream-resize"
        role="separator"
        aria-orientation="horizontal"
        aria-label={t('voice.resizeTheVideo')}
        title={t('voice.dragToResize')}
        onPointerDown={(e) => resizeStage(slot, e)}
      />
    </section>,
    slot,
  )
}
