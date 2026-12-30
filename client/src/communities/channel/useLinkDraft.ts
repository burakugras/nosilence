// SPDX-License-Identifier: AGPL-3.0-only
import { useEffect, useState } from 'react'
import { firstLink, makePreview, usePreviewsOn, type LinkDraft } from '../../links/preview'

/** Wait this long after typing stops before making a link's preview. */
const PREVIEW_AFTER_MS = 700

/**
 * The card of the first link being written (ADR 0041), and the links whose
 * card the writer took off.
 */
export function useLinkDraft(text: string, closed: boolean) {
  const [linkDraft, setLinkDraft] = useState<{ url: string; card: LinkDraft | null | 'loading' }>()
  const [noPreview, setNoPreview] = useState<string[]>([])
  const previews = usePreviewsOn()
  const linkNow = previews && !closed ? firstLink(text) : undefined
  const wanted = linkNow && !noPreview.includes(linkNow) ? linkNow : undefined
  useEffect(() => {
    if (wanted === linkDraft?.url) return
    const timer = window.setTimeout(() => {
      if (!wanted) return setLinkDraft(undefined)
      setLinkDraft({ url: wanted, card: 'loading' })
      void makePreview(wanted).then((card) =>
        setLinkDraft((d) => (d?.url === wanted ? { url: wanted, card } : d)),
      )
    }, PREVIEW_AFTER_MS)
    return () => window.clearTimeout(timer)
  }, [wanted, linkDraft?.url])

  return {
    draft: linkDraft,
    /** The card to send with `text`. One still being made is left out: sending does not wait. */
    cardFor(sent: string) {
      const card = linkDraft?.card && linkDraft.card !== 'loading' ? linkDraft.card : undefined
      return card && firstLink(sent) === card.url ? card : undefined
    },
    takeOff(url: string) {
      setNoPreview((urls) => [...urls, url])
      setLinkDraft(undefined)
    },
    /** Sent: the next message starts with every card allowed again. */
    forgetTakenOff: () => setNoPreview([]),
  }
}
