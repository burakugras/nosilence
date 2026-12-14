// SPDX-License-Identifier: AGPL-3.0-only
import { useEffect, useId, useRef, useState, type Ref } from 'react'
import { useTranslation } from 'react-i18next'
import { Icon } from './Icon'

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
  preview,
}: {
  label: string
  accept: string
  file: File | null
  onPick: (file: File | null) => void
  inputRef?: Ref<HTMLInputElement>
  /** Show the chosen file before it is added: its picture, or a play button (ADR 0095). */
  preview?: 'picture' | 'sound'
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
      {file && preview && (
        // A new file starts a new preview (not playing).
        <Preview
          key={`${file.name}:${file.size}:${file.lastModified}`}
          file={file}
          kind={preview}
        />
      )}
    </div>
  )
}

// Files about to be added, each shown from one local link (as LinkCard's drafts).
const drafts = new WeakMap<File, string>()

function draftLink(file: File) {
  let link = drafts.get(file)
  if (!link) {
    link = URL.createObjectURL(file)
    drafts.set(file, link)
  }
  return link
}

/** The chosen file, shown or played from memory; nothing is sent yet. */
function Preview({ file, kind }: { file: File; kind: 'picture' | 'sound' }) {
  const { t } = useTranslation()
  const url = draftLink(file)
  const [playing, setPlaying] = useState(false)
  const audio = useRef<HTMLAudioElement | null>(null)
  // Stop playing when the file changes or the form goes.
  useEffect(() => () => audio.current?.pause(), [])

  if (kind === 'picture')
    return (
      <span className="file-pick-preview">
        <img src={url} alt={t('ui.chosenPicture')} />
      </span>
    )

  function toggle() {
    if (playing) {
      audio.current?.pause()
      setPlaying(false)
      return
    }
    const a = new Audio(url)
    a.onended = () => setPlaying(false)
    audio.current = a
    setPlaying(true)
    a.play().catch(() => setPlaying(false))
  }

  return (
    <button type="button" className="secondary file-pick-play" onClick={toggle}>
      <Icon name={playing ? 'stop' : 'play'} />
      {playing ? t('ui.stopTheSound') : t('ui.playTheSound')}
    </button>
  )
}
