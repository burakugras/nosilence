// SPDX-License-Identifier: AGPL-3.0-only
// The stage in a window outside the app (ADR 0166).
import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { getControls, resetControlsForTests } from './callState'
import { SmallStage } from './SmallStage'
import { StageFrame } from './StageFrame'
import { resetVoiceSettingsForTests, updateVoiceSettings } from './settings'
import { bringStageIn, moveStageOut } from './stageOut'

let tellAway: (away: boolean) => void
const shell = vi.hoisted(() => ({
  isDesktop: true,
  canOpenStageWindow: () => true,
  openStageWindow: vi.fn(),
  closeStageWindow: vi.fn(),
  dragStageWindow: vi.fn(),
  shiftStageWindow: vi.fn(),
  // The app's window minimised (true) or back (false).
  onWindowAway: (handler: (away: boolean) => void) => {
    tellAway = handler
    return () => {}
  },
}))
vi.mock('../platform', async (original) => ({
  ...(await original<typeof import('../platform')>()),
  ...shell,
}))

let frame: HTMLIFrameElement
const view = (p: { stays?: boolean } = {}) => (
  <>
    <SmallStage />
    <StageFrame
      label="Ada's screen"
      mark={null}
      title="Ada's screen"
      closeLabel="Stop watching"
      onClose={() => {}}
      resizeLabel="Resize"
      {...p}
    >
      <video />
    </StageFrame>
  </>
)
const there = () => within(frame.contentDocument!.body)
const out = async () => {
  fireEvent.click(screen.getByRole('button', { name: 'Show in a window over other programs' }))
  await act(async () => {})
}

beforeEach(() => {
  localStorage.clear()
  resetControlsForTests()
  resetVoiceSettingsForTests()
  frame = document.body.appendChild(document.createElement('iframe'))
  shell.openStageWindow.mockReset().mockResolvedValue(frame.contentWindow)
  shell.closeStageWindow.mockReset()
  shell.shiftStageWindow.mockReset()
})
afterEach(() => {
  act(() => bringStageIn())
  frame.remove()
  delete document.documentElement.dataset.theme
  vi.useRealTimers()
})

describe('the stage outside the app', () => {
  it('moves into the window, in the look of the app, and comes back', async () => {
    document.documentElement.dataset.theme = 'dark'
    render(view())
    await out()
    expect(screen.queryByRole('region', { name: "Ada's screen" })).toBeNull()
    expect(there().getByRole('region', { name: "Ada's screen" })).toBeInTheDocument()
    expect(frame.contentDocument!.documentElement.dataset.theme).toBe('dark')

    document.documentElement.dataset.theme = 'light'
    await act(async () => {})
    expect(frame.contentDocument!.documentElement.dataset.theme).toBe('light')

    fireEvent.click(there().getByRole('button', { name: 'Mute' }))
    expect(getControls().muted).toBe(true)

    fireEvent.click(there().getByRole('button', { name: 'Bring back into the app' }))
    expect(shell.closeStageWindow).toHaveBeenCalledWith(frame.contentWindow, true)
    expect(screen.getByRole('region', { name: "Ada's screen" })).toBeInTheDocument()
  })

  it('moves with the arrow keys, and with Shift changes size', async () => {
    render(view())
    await out()
    const grip = there().getByRole('button', { name: /^Move the window/ })
    fireEvent.keyDown(grip, { key: 'ArrowUp' })
    expect(shell.shiftStageWindow).toHaveBeenLastCalledWith(0, -32, false)
    fireEvent.keyDown(grip, { key: 'ArrowRight', shiftKey: true })
    expect(shell.shiftStageWindow).toHaveBeenLastCalledWith(32, 0, true)
  })

  it('comes back when the system closes the window', async () => {
    render(view())
    await out()
    act(() => void frame.contentWindow!.dispatchEvent(new Event('pagehide')))
    expect(screen.getByRole('region', { name: "Ada's screen" })).toBeInTheDocument()
  })

  it('the window closes shortly after nothing is left to show', async () => {
    const { rerender } = render(view())
    await out()
    vi.useFakeTimers()
    rerender(<SmallStage />)
    act(() => void vi.advanceTimersByTime(1000))
    expect(shell.closeStageWindow).not.toHaveBeenCalled()
    act(() => void vi.advanceTimersByTime(1000))
    expect(shell.closeStageWindow).toHaveBeenCalledWith(frame.contentWindow, false)
  })

  it('what stays in the app has no button for it, and brings the stage back', async () => {
    const { rerender } = render(view())
    await out()
    rerender(view({ stays: true }))
    expect(shell.closeStageWindow).toHaveBeenCalledWith(frame.contentWindow, true)
    expect(screen.getByRole('region', { name: "Ada's screen" })).toBeInTheDocument()
    expect(
      screen.queryByRole('button', { name: 'Show in a window over other programs' }),
    ).toBeNull()
  })

  it('nothing changes when no window could be opened', async () => {
    shell.openStageWindow.mockResolvedValue(null)
    render(view())
    await act(moveStageOut)
    expect(screen.getByRole('region', { name: "Ada's screen" })).toBeInTheDocument()
  })
})

describe('the stage going outside by itself (ADR 0181)', () => {
  const away = (now: boolean) => act(async () => void tellAway(now))
  afterEach(() => away(false))

  it('stays in the app until the user chose it', async () => {
    render(view())
    await away(true)
    expect(shell.openStageWindow).not.toHaveBeenCalled()
  })

  it('goes out with the app minimised and comes back with it', async () => {
    updateVoiceSettings({ stageByItself: true })
    render(view())
    await away(true)
    expect(there().getByRole('region', { name: "Ada's screen" })).toBeInTheDocument()
    await away(false)
    // The app is there already: nothing brings it forward.
    expect(shell.closeStageWindow).toHaveBeenCalledWith(frame.contentWindow, false)
    expect(screen.getByRole('region', { name: "Ada's screen" })).toBeInTheDocument()
  })

  it('a window opened by its button stays when the app is back', async () => {
    updateVoiceSettings({ stageByItself: true })
    render(view())
    await out()
    await away(true)
    await away(false)
    expect(shell.openStageWindow).toHaveBeenCalledTimes(1)
    expect(shell.closeStageWindow).not.toHaveBeenCalled()
  })

  it('opens nothing with an empty stage, or for what stays in the app', async () => {
    updateVoiceSettings({ stageByItself: true })
    const { rerender } = render(<SmallStage />)
    await away(true)
    await away(false)
    rerender(view({ stays: true }))
    await away(true)
    expect(shell.openStageWindow).not.toHaveBeenCalled()
  })

  it('the app back before the window was there: the stage is in the app', async () => {
    updateVoiceSettings({ stageByItself: true })
    let opened: (w: Window | null) => void = () => {}
    shell.openStageWindow.mockReturnValue(new Promise((r) => (opened = r)))
    render(view())
    await away(true)
    await away(false)
    await act(async () => opened(frame.contentWindow))
    expect(shell.closeStageWindow).toHaveBeenCalledWith(frame.contentWindow, false)
    expect(screen.getByRole('region', { name: "Ada's screen" })).toBeInTheDocument()
  })

  it('what cannot be outside goes in without bringing the app forward', async () => {
    updateVoiceSettings({ stageByItself: true })
    const { rerender } = render(view())
    await away(true)
    rerender(view({ stays: true }))
    expect(shell.closeStageWindow).toHaveBeenCalledWith(frame.contentWindow, false)
  })
})
