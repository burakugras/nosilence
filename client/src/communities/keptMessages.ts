// SPDX-License-Identifier: AGPL-3.0-only
import type { Message } from '../api/messages'

/** What a place keeps in memory for the next visit (ADR 0080). */
export type KeptMessages = { messages: Message[]; hasMore: boolean; readSeq: number }

/** The latest messages a channel keeps in memory. */
export const KEPT_MESSAGES = 50

export const messagesKey = (channelId: string, thread?: string) =>
  thread ? `messages:${channelId}:thread:${thread}` : `messages:${channelId}`
