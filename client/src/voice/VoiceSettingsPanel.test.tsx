// SPDX-License-Identifier: AGPL-3.0-only
import { act, fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { getVoiceSettings, resetVoiceSettingsForTests, updateVoiceSettings } from './settings'
import { VoiceSettingsPanel } from './VoiceSettingsPanel'

const device = (kind: MediaDeviceKind, deviceId: string, label: string) =>
  ({ kind, deviceId, label, groupId: '' }) as MediaDeviceInfo

const keyboard = (type: string, key: string, code: string) =>
  act(() => {
    window.dispatchEvent(new KeyboardEvent(type, { key, code }))
  })

describe('VoiceSettingsPanel', () => {
  beforeEach(() => {
    localStorage.clear()
    resetVoiceSettingsForTests()
    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: {
        enumerateDevices: () =>
          Promise.resolve([
            device('audioinput', 'default', 'Default'),
            device('audioinput', 'mic-1', 'USB headset'),
            device('audiooutput', 'spk-1', 'Speakers'),
          ]),
        addEventListener: () => {},
        removeEventListener: () => {},
      },
    })
  })

  it('chooses the microphone and keeps the choice', async () => {
    render(<VoiceSettingsPanel />)
    await screen.findByRole('option', { name: 'USB headset' })
    fireEvent.change(screen.getByRole('combobox', { name: 'Microphone' }), {
      target: { value: 'mic-1' },
    })
    expect(getVoiceSettings().microphoneId).toBe('mic-1')
    // "Default" is the same as "System default", so it is not listed twice.
    expect(screen.queryByRole('option', { name: 'Default' })).toBeNull()
  })

  it('switches to push-to-talk and records new keys', async () => {
    render(<VoiceSettingsPanel />)
    await screen.findByRole('option', { name: 'USB headset' })
    fireEvent.click(
      screen.getByRole('radio', { name: 'Push to talk Sent while you hold Ctrl + Shift' }),
    )
    expect(getVoiceSettings().mode).toBe('push')

    fireEvent.click(screen.getByRole('button', { name: 'Change keys' }))
    keyboard('keydown', 'Alt', 'AltLeft')
    keyboard('keydown', 'v', 'KeyV')
    expect(screen.getByText('Alt + V')).toBeInTheDocument()
    keyboard('keyup', 'v', 'KeyV')
    keyboard('keyup', 'Alt', 'AltLeft')
    expect(getVoiceSettings().pushKeys).toEqual(['Alt', 'KeyV'])
    expect(
      screen.getByRole('radio', { name: 'Push to talk Sent while you hold Alt + V' }),
    ).toBeChecked()
  })

  it('Escape cancels recording keys', async () => {
    render(<VoiceSettingsPanel />)
    await screen.findByRole('option', { name: 'USB headset' })
    fireEvent.click(screen.getByRole('radio', { name: /Push to talk/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Change keys' }))
    keyboard('keydown', 'Escape', 'Escape')
    expect(screen.getByRole('button', { name: 'Change keys' })).toBeInTheDocument()
    expect(getVoiceSettings().pushKeys).toEqual(['Ctrl', 'Shift'])
  })

  it('a test closed while the microphone opens does not leave it on (ADR 0206)', async () => {
    const stop = vi.fn()
    let opened = (_stream: unknown) => {}
    Object.assign(navigator.mediaDevices, {
      getUserMedia: () => new Promise((resolve) => (opened = resolve)),
    })
    updateVoiceSettings({ noise: 'standard' })
    const { unmount } = render(<VoiceSettingsPanel />)
    await screen.findByRole('option', { name: 'USB headset' })
    fireEvent.click(screen.getByRole('button', { name: 'Test microphone' }))
    unmount()
    await act(async () => opened({ getAudioTracks: () => [{ stop, addEventListener: vi.fn() }] }))
    expect(stop).toHaveBeenCalled()
  })

  it('chooses the noise suppression; Strong only where the browser can run it (ADR 0024)', async () => {
    render(<VoiceSettingsPanel />)
    await screen.findByRole('option', { name: 'USB headset' })
    expect(screen.getByRole('radio', { name: /^Standard/ })).toBeChecked()
    fireEvent.click(screen.getByRole('radio', { name: /^Off/ }))
    expect(getVoiceSettings().noise).toBe('off')
    // No audio worklets in this test browser.
    expect(screen.getByRole('radio', { name: /^Strong/ })).toBeDisabled()
  })

  it('says in a call when Strong could not start', async () => {
    act(() => updateVoiceSettings({ noise: 'strong' }))
    render(<VoiceSettingsPanel noiseFailed />)
    expect(await screen.findByText(/Strong could not start on this device/)).toBeInTheDocument()
  })
})
