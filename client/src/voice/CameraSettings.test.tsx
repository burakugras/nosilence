// SPDX-License-Identifier: AGPL-3.0-only
import { act, fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { BlurError, canBlur } from './backgroundBlur'
import { CameraSettings } from './CameraSettings'
import { openCamera, type OpenedCamera } from './openCamera'
import { getVoiceSettings, resetVoiceSettingsForTests, updateVoiceSettings } from './settings'

vi.mock('./openCamera', () => ({ openCamera: vi.fn() }))
vi.mock('./backgroundBlur', async (original) => ({
  ...(await original<typeof import('./backgroundBlur')>()),
  canBlur: vi.fn(),
}))

const opened = (blur: boolean) =>
  ({ track: {}, blur, onEnded: () => {}, stop: vi.fn() }) as unknown as OpenedCamera

describe('the blurred background in the settings (ADR 0171)', () => {
  beforeEach(() => {
    localStorage.clear()
    resetVoiceSettingsForTests()
    vi.stubGlobal('MediaStream', class {})
    vi.mocked(canBlur).mockReturnValue(true)
    vi.mocked(openCamera).mockReset()
  })
  const show = () => render(<CameraSettings devices={[]} onAllowed={() => {}} />)
  const box = () => screen.getByRole('checkbox', { name: 'Blur my background' })

  it('opens the preview anew when it changes, and closes the one before', async () => {
    const [plain, blurred] = [opened(false), opened(true)]
    vi.mocked(openCamera).mockResolvedValueOnce(plain).mockResolvedValueOnce(blurred)
    show()
    fireEvent.click(screen.getByRole('button', { name: 'Preview camera' }))
    await screen.findByLabelText('Camera preview')
    await act(async () => void fireEvent.click(box()))
    expect(getVoiceSettings().cameraBlur).toBe(true)
    expect(vi.mocked(openCamera).mock.lastCall?.[0]).toMatchObject({ blur: true })
    expect(plain.stop).toHaveBeenCalled()
    expect(blurred.stop).not.toHaveBeenCalled()
  })

  it('shows no picture when the blur cannot start', async () => {
    updateVoiceSettings({ cameraBlur: true })
    vi.mocked(openCamera).mockRejectedValue(new BlurError('no'))
    show()
    fireEvent.click(screen.getByRole('button', { name: 'Preview camera' }))
    await screen.findByText('The background could not be blurred.')
    expect(screen.queryByLabelText('Camera preview')).toBeNull()
  })

  it('closes a camera that opens after the panel is gone', async () => {
    const late = opened(false)
    let answer: (camera: OpenedCamera) => void = () => {}
    vi.mocked(openCamera).mockReturnValue(new Promise((done) => (answer = done)))
    const { unmount } = show()
    fireEvent.click(screen.getByRole('button', { name: 'Preview camera' }))
    unmount()
    await act(async () => answer(late))
    expect(late.stop).toHaveBeenCalled()
  })

  it('is not offered without a graphics card, but can be turned off', () => {
    vi.mocked(canBlur).mockReturnValue(false)
    show()
    expect(box()).toBeDisabled()
    expect(screen.getByText(/no graphics card/)).toBeInTheDocument()
    act(() => updateVoiceSettings({ cameraBlur: true }))
    expect(box()).toBeEnabled()
  })
})
