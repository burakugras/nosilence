// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A community emoji in text (ADR 0038): `<:name:id>` inside the sealed text,
 * `:name:` in the composer, `c:id` as a reaction. Nothing here touches keys,
 * so the message screens can use it on its own.
 */
import type { CustomEmoji } from './customEmoji'

const WIRE = /<:([a-z0-9_]{2,32}):([0-9a-f-]{36})>/g
// :name: that is not already inside <:name:id>.
const TYPED = /(?<![<\w]):([a-z0-9_]{2,32}):(?![0-9a-f-]{36}>)/g

/** `:name:` of the community's emoji made `<:name:id>`, before sealing a message. */
export const toWire = (text: string, emoji: CustomEmoji[]) =>
  emoji.length === 0
    ? text
    : text.replace(TYPED, (all, name: string) => {
        const e = emoji.find((x) => x.name === name)
        return e ? `<:${e.name}:${e.id}>` : all
      })

/** `<:name:id>` shown as `:name:` in the composer (editing a message). */
export const toTyped = (text: string) => text.replace(WIRE, ':$1:')

/** The reaction a community emoji makes. */
export const reactionOf = (emoji: CustomEmoji) => `c:${emoji.id}`
export const customReactionId = (reaction: string) =>
  reaction.startsWith('c:') ? reaction.slice(2) : undefined
