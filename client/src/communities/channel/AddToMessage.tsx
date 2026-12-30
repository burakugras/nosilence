// SPDX-License-Identifier: AGPL-3.0-only
import { useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { Icon } from '../../ui/Icon'
import { usePhone } from '../../ui/phone'
import { ToolSheet } from '../../ui/ToolSheet'

/** The composer's tools: files, a poll, a group post, GIFs; on a phone behind a "+". */
export function AddToMessage({
  disabled,
  addFiles,
  onPoll,
  onGroup,
  gifsOpen,
  onGifs,
  onSchedule,
  scheduleDisabled,
}: {
  disabled: boolean
  addFiles: (files: FileList) => void
  onPoll: () => void
  /** Where a group can be looked for (ADR 0118). */
  onGroup?: () => void
  gifsOpen: boolean
  onGifs: (button: HTMLElement) => void
  /** Where what is written can be sent later (ADR 0121). */
  onSchedule?: (button: HTMLElement) => void
  scheduleDisabled: boolean
}) {
  const { t } = useTranslation()
  const phone = usePhone()
  const fileInput = useRef<HTMLInputElement>(null)
  return (
    <ToolSheet label={t('phone.addToMessage')} icon="plus">
      <button
        type="button"
        className="icon-button attach-button"
        aria-label={t('communities.addFiles')}
        title={t('communities.addFilesUpTo5')}
        disabled={disabled}
        onClick={() => fileInput.current?.click()}
      >
        <Icon name="paperclip" />
      </button>
      <input
        ref={fileInput}
        type="file"
        multiple
        hidden
        onChange={(e) => {
          if (e.target.files) addFiles(e.target.files)
          e.target.value = ''
        }}
      />
      <button
        type="button"
        className="icon-button poll-button"
        aria-label={t('communities.createAPoll')}
        aria-haspopup="dialog"
        title={t('communities.poll')}
        onClick={onPoll}
      >
        <Icon name="poll" />
      </button>
      {onGroup && (
        <button
          type="button"
          className="icon-button group-button"
          aria-label={t('groups.lookForAGroup')}
          aria-haspopup="dialog"
          title={t('groups.lookForAGroupShort')}
          onClick={onGroup}
        >
          <Icon name="gamepad" />
        </button>
      )}
      <button
        type="button"
        className="icon-button gif-button"
        aria-label={t('communities.sendAGif')}
        aria-haspopup="dialog"
        aria-expanded={gifsOpen}
        title={t('communities.gif')}
        onClick={(e) => onGifs(e.currentTarget)}
      >
        <span className="gif-button-label">{t('communities.gif')}</span>
      </button>
      {phone && onSchedule && (
        <button
          type="button"
          className="icon-button"
          aria-label={t('scheduled.scheduleMessage')}
          disabled={scheduleDisabled}
          onClick={(e) => onSchedule(e.currentTarget)}
        >
          <Icon name="clock" />
        </button>
      )}
    </ToolSheet>
  )
}
