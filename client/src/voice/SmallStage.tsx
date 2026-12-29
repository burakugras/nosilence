// SPDX-License-Identifier: AGPL-3.0-only
import { useCallback, useEffect, useLayoutEffect } from 'react'
import { addStreamSlot } from './screenShare'
import { useStageFloat } from './stageFloat'
import { followTheApp } from './stageOut'

// One element for as long as the app runs. The layout is built anew between
// Home and a community; the window is carried over with its player playing.
let kept: HTMLDivElement | undefined
function theWindow() {
  if (!kept) {
    kept = document.createElement('div')
    kept.className = 'stage-float'
  }
  return kept
}

/**
 * Away from the call's own page, what is on the stage shows here (ADR 0163):
 * a small window in a corner of the main column.
 */
export function SmallStage() {
  const { corner, width } = useStageFloat()
  const ref = useCallback((el: HTMLDivElement | null) => {
    if (!el) return
    const box = theWindow()
    el.append(box)
    const release = addStreamSlot(box, 'small')
    return () => {
      release()
      // Already carried over when the next layout came first.
      if (box.parentElement === el) box.remove()
    }
  }, [])
  useLayoutEffect(() => {
    theWindow().dataset.corner = corner
    theWindow().style.width = `${width}px`
  }, [corner, width])
  useEffect(followTheApp, [])
  return <div className="stage-place" ref={ref} />
}
