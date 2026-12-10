// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The top of Home (ADR 0055): the pattern band with a greeting for the time
 * of day. Decorative but for the greeting.
 */
import { PatternBand } from '../ui/PatternBand'

function greeting(now = new Date()) {
  const hour = now.getHours()
  if (hour < 5) return 'Good night'
  if (hour < 12) return 'Good morning'
  if (hour < 18) return 'Good afternoon'
  return 'Good evening'
}

export function HomeBand({ name }: { name: string }) {
  return (
    <div className="home-band">
      <PatternBand />
      <div className="home-greeting">
        <span className="lobby-label">Home</span>
        <h2>
          {greeting()}, {name}
        </h2>
      </div>
    </div>
  )
}
