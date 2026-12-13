// SPDX-License-Identifier: AGPL-3.0-only
import { useId, type Ref } from 'react'
import { useTranslation } from 'react-i18next'

/**
 * A file field in the app's own look (ADR 0087): the browser's "Choose File /
 * No file chosen" control is hidden (its words follow the browser, not the
 * app's language) and a button with the chosen file's name stands in for it.
 * The real input lies over the button, so it keeps its name, focus and click.
 */
export function FilePick({
  label,
  accept,
  file,
  onPick,
  inputRef,
}: {
  label: string
  accept: string
  file: File | null
  onPick: (file: File | null) => void
  inputRef?: Ref<HTMLInputElement>
}) {
  const { t } = useTranslation()
  const id = useId()
  return (
    <div className="file-pick">
      <label htmlFor={id}>{label}</label>
      <span className="file-pick-row">
        <input
          id={id}
          ref={inputRef}
          type="file"
          accept={accept}
          onChange={(e) => onPick(e.target.files?.[0] ?? null)}
        />
        <span className="file-pick-button" aria-hidden="true">
          {t('ui.chooseFile')}
        </span>
        <span className={file ? 'file-pick-name' : 'file-pick-name none'} aria-hidden="true">
          {file ? file.name : t('ui.noFileChosen')}
        </span>
      </span>
    </div>
  )
}
