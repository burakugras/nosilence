// SPDX-License-Identifier: AGPL-3.0-only
import { useTranslation } from 'react-i18next'
import { useEffect, useState } from 'react'
import { open } from '../attachments/files'
import { openLink } from '../platform'
import { Icon } from '../ui/Icon'
import type { LinkDraft, LinkPreview } from './preview'

/**
 * A link's card (ADR 0041): its site, its title (the link), a short
 * description and a small picture. In a message its picture is an encrypted
 * file, opened here; in the composer it is the picture about to be sent, and
 * the card can be taken off.
 */
export function LinkCard({
  link,
  onRemove,
}: {
  link: LinkPreview | LinkDraft
  /** In the composer: send the message without the card. */
  onRemove?: () => void
}) {
  const { t } = useTranslation()
  const { picture, coming } = usePicture(link)
  return (
    <div className={onRemove ? 'link-card draft' : 'link-card'}>
      <div className="link-card-text">
        {link.site && <span className="link-card-site">{link.site}</span>}
        <a
          className="link-card-title"
          href={link.url}
          target="_blank"
          rel="noopener noreferrer nofollow"
          onClick={(e) => {
            e.preventDefault()
            openLink(link.url)
          }}
        >
          {link.title}
        </a>
        {link.description && <p className="link-card-description">{link.description}</p>}
      </div>
      {picture ? (
        <img className="link-card-picture" src={picture} alt="" />
      ) : (
        // Its place, so the card does not grow and push the last message out
        // of sight when the picture opens (ADR 0156).
        coming && <span className="link-card-picture" aria-hidden="true" />
      )}
      {onRemove && (
        <button
          type="button"
          className="icon-button link-card-remove"
          aria-label={t('links.removeTheLinkPreview')}
          title={t('links.removeThePreview')}
          onClick={onRemove}
        >
          <Icon name="close" />
        </button>
      )}
    </div>
  )
}

// Pictures about to be sent, each shown from one local link (they are small).
const drafts = new WeakMap<Blob, string>()

function draftLink(blob: Blob) {
  let link = drafts.get(blob)
  if (!link) {
    link = URL.createObjectURL(blob)
    drafts.set(blob, link)
  }
  return link
}

/**
 * The card's picture as a local link: decrypted, or the one about to go.
 * `coming` while it is being opened.
 */
function usePicture(link: LinkPreview | LinkDraft) {
  const [opened, setOpened] = useState<string>()
  const [failed, setFailed] = useState(false)
  const image = 'image' in link ? link.image : undefined
  const draft = 'picture' in link ? link.picture : undefined
  useEffect(() => {
    if (!image?.url) return
    let live = true
    open(image)
      .then((s) => live && setOpened(s))
      .catch(() => live && setFailed(true))
    return () => {
      live = false
    }
  }, [image])
  if (draft) return { picture: draftLink(draft.blob), coming: false }
  return { picture: opened, coming: !!image?.url && !failed }
}
