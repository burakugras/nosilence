// SPDX-License-Identifier: AGPL-3.0-only
import { useEffect, useRef, useState } from 'react'

/**
 * A block of code in a message. A line too long for it scrolls sideways, and
 * then the block is a Tab stop, so the arrow keys can read it to its end
 * (ADR 0157); one that fits adds no stop.
 */
export function CodeBlock({ text, language }: { text: string; language?: string }) {
  const ref = useRef<HTMLPreElement>(null)
  const [scrolls, setScrolls] = useState(false)
  useEffect(() => {
    const el = ref.current
    if (!el || typeof ResizeObserver === 'undefined') return
    const watch = new ResizeObserver(() => setScrolls(el.scrollWidth > el.clientWidth))
    watch.observe(el)
    return () => watch.disconnect()
  }, [text])
  return (
    <pre
      ref={ref}
      className="code-block"
      data-language={language}
      tabIndex={scrolls ? 0 : undefined}
    >
      <code>{text}</code>
    </pre>
  )
}
