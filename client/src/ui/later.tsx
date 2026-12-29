// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Parts of the app that come after the start (ADR 0187): each is a file of its
 * own, fetched when it is first shown, or before that in a quiet moment, so
 * that by the time someone clicks it is mostly there.
 */
import { useEffect, useState, type ComponentType, type ReactNode } from 'react'
import { loadCode } from '../loadCode'

const all: (() => Promise<void>)[] = []

/**
 * The component `load` brings. Once it is here it is drawn at once, like any
 * other; until then `instead` stands in its place. One that cannot be had
 * fails like a part that breaks: the guard around it says so and offers
 * another try.
 */
export function later<P extends object>(load: () => Promise<ComponentType<P>>) {
  let Part: ComponentType<P> | undefined
  let loading: Promise<void> | undefined
  const fetchIt = () =>
    (loading ??= loadCode(load).then(
      (part) => {
        Part = part
      },
      (e: unknown) => {
        // Not kept: the next to need it asks anew.
        loading = undefined
        throw e
      },
    ))
  all.push(fetchIt)

  function Later({ instead = null, ...props }: P & { instead?: ReactNode }) {
    const [came, setCame] = useState<{ error?: unknown }>()
    useEffect(() => {
      if (Part) return
      let live = true
      fetchIt().then(
        () => live && setCame({}),
        (error: unknown) => live && setCame({ error: error ?? new Error('no code') }),
      )
      return () => {
        live = false
      }
    }, [])
    if (Part) return <Part {...(props as unknown as P)} />
    if (came?.error) throw came.error
    return instead
  }
  /** Has it ready before it is shown, so that it is drawn at once. */
  Later.ahead = () => void fetchIt().catch(() => undefined)
  return Later
}

const quiet = (then: () => void) =>
  typeof requestIdleCallback === 'function'
    ? requestIdleCallback(then, { timeout: 5000 })
    : setTimeout(then, 200)

/** Fetches every part, one after another, whenever nothing else is going on. */
export async function fetchTheRest() {
  for (const fetchIt of all) {
    await new Promise<void>((resolve) => void quiet(resolve))
    await fetchIt().catch(() => undefined)
  }
}
