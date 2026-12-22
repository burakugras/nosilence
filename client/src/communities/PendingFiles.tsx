// SPDX-License-Identifier: AGPL-3.0-only
import { useTranslation } from 'react-i18next'
import { useCallback, useState } from 'react'
import { fileKind, formatSize, KIND_ICON } from '../attachments/files'
import { Icon } from '../ui/Icon'

/**
 * The files waiting under the composer (ADR 0104): a picture shows small, so
 * the right one is on its way; others show their kind's mark (ADR 0113).
 */
export function PendingFiles({
  files,
  disabled,
  onRemove,
}: {
  files: File[]
  disabled: boolean
  onRemove: (index: number) => void
}) {
  const { t } = useTranslation()
  return (
    <ul className="pending-files" aria-label={t('communities.filesToSend')}>
      {files.map((f, i) => (
        <li key={`${f.name}-${i}`}>
          <Thumbnail file={f} />
          <span className="name">{f.name}</span>
          <span className="muted size">{formatSize(f.size)}</span>
          <button
            type="button"
            className="icon-button"
            aria-label={t('communities.remove', { name: f.name })}
            disabled={disabled}
            onClick={() => onRemove(i)}
          >
            <Icon name="close" />
          </button>
        </li>
      ))}
    </ul>
  )
}

function Thumbnail({ file }: { file: File }) {
  const [broken, setBroken] = useState(false)
  // The picture's address lives as long as its element (a ref's cleanup).
  const show = useCallback(
    (img: HTMLImageElement | null) => {
      if (!img) return
      const url = URL.createObjectURL(file)
      img.src = url
      return () => URL.revokeObjectURL(url)
    },
    [file],
  )
  const picture =
    file.type.startsWith('image/') && typeof URL.createObjectURL === 'function' && !broken
  return picture ? (
    <img className="pending-thumb" ref={show} alt="" onError={() => setBroken(true)} />
  ) : (
    <span className="file-kind" data-kind={fileKind(file)}>
      <Icon name={KIND_ICON[fileKind(file)]} />
    </span>
  )
}
