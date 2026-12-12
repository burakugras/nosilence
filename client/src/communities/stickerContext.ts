// SPDX-License-Identifier: AGPL-3.0-only
import { createContext, useContext } from 'react'
import type { AttachmentMeta } from '../attachments/files'
import type { Sticker } from './stickers'

/**
 * The open community's stickers (ADR 0065); none in conversations, where
 * they cannot be sent. `loaded` tells "not yet known" from "deleted".
 */
export type StickerView = { list: Sticker[]; byId: Map<string, Sticker>; loaded: boolean }

/** A sticker file that moves when shown (kept as it was added). */
export const moves = (file: Pick<AttachmentMeta, 'type' | 'animated'>) =>
  file.type === 'image/gif' || !!file.animated

export const NO_STICKERS: StickerView = { list: [], byId: new Map(), loaded: false }
export const StickerContext = createContext<StickerView>(NO_STICKERS)
export const useStickerView = () => useContext(StickerContext)
