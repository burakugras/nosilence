// SPDX-License-Identifier: AGPL-3.0-only
import { useTranslation } from 'react-i18next'
import { Icon } from '../ui/Icon'
import { canBlur } from './backgroundBlur'
import { unfocusCamera, useCamera, useCameraVideos } from './camera'
import { CameraVideo } from './CameraVideo'
import { useCallPeople, useScreenShare } from './screenShare'
import { updateVoiceSettings, useVoiceSettings } from './settings'
import { StageFrame } from './StageFrame'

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

  const track = focused ? videos[focused] : undefined
  if (!focused || watching || !track) return null
  const self = focused === selfId
  const name = self
    ? t('voice.you')
    : (people.find((p) => p.id === focused)?.display_name ?? t('voice.someone'))
  const title = self ? t('voice.yourCamera') : t('voice.sCamera', { name })
  return (
    <StageFrame
      className="camera-stage"
      label={title}
      mark={<Icon name="camera" />}
      title={title}
      closeLabel={t('voice.closeTheLargeVideo')}
      onClose={unfocusCamera}
      extra={self && <BlurButton />}
      resizeLabel={t('voice.resizeTheVideo')}
    >
      <CameraVideo track={track} mirrored={self} className="stream-video" />
    </StageFrame>
  )
}

/** Blurs the user's background, or not, during the call (ADR 0171). */
function BlurButton() {
  const { t } = useTranslation()
  const { cameraBlur } = useVoiceSettings()
  const { busy } = useCamera()
  if (!canBlur() && !cameraBlur) return null
  const label = t('voice.blurMyBackground')
  return (
    <button
      type="button"
      className="icon-button"
      aria-label={label}
      title={label}
      aria-pressed={cameraBlur}
      disabled={busy}
      onClick={() => updateVoiceSettings({ cameraBlur: !cameraBlur })}
    >
      <Icon name="blur" />
    </button>
  )
}
