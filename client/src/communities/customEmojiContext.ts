// SPDX-License-Identifier: AGPL-3.0-only
import { createContext, useContext } from 'react'
import type { CustomEmoji } from './customEmoji'

/** The open community's own emoji (ADR 0038); none in conversations. */
export type CustomEmojiView = { list: CustomEmoji[]; byId: Map<string, CustomEmoji> }

export const NO_CUSTOM_EMOJI: CustomEmojiView = { list: [], byId: new Map() }
export const CustomEmojiContext = createContext<CustomEmojiView>(NO_CUSTOM_EMOJI)
export const useCustomEmojiView = () => useContext(CustomEmojiContext)
