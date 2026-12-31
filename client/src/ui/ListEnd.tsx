// SPDX-License-Identifier: AGPL-3.0-only
import { useEffect, useRef } from 'react'

/** Reaches up over the last rows, so it is seen before the end is. */
export function ListEnd({ onNear }: { onNear: () => void }) {
  const ref = useRef<HTMLSpanElement>(null)
  const near = useRef(onNear)
  useEffect(() => {
    const watch = new IntersectionObserver((seen) => {
      if (!seen.some((s) => s.isIntersecting)) return
      watch.disconnect()
      near.current()
    })
    watch.observe(ref.current!)
    return () => watch.disconnect()
  }, [])
  return (
    <div className="list-end" aria-hidden="true">
      <span ref={ref} />
    </div>
  )
}
