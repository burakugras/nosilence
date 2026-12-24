// SPDX-License-Identifier: AGPL-3.0-only
import { fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it } from 'vitest'
import { getVoiceSettings, resetVoiceSettingsForTests } from './settings'
import { StreamSound } from './StreamView'

describe('the stream sound control', () => {
  beforeEach(() => {
    localStorage.clear()
    resetVoiceSettingsForTests()
  })

  it('turns the sound off and on, keeping the volume', () => {
    render(<StreamSound />)
    fireEvent.change(screen.getByRole('slider', { name: 'Stream volume' }), {
      target: { value: '40' },
    })
    expect(getVoiceSettings().streamVolume).toBe(0.4)

    fireEvent.click(screen.getByRole('button', { name: "Turn off the stream's sound" }))
    expect(getVoiceSettings()).toMatchObject({ streamMuted: true, streamVolume: 0.4 })
    expect(screen.getByRole('slider', { name: 'Stream volume' })).toHaveValue('0')

    fireEvent.click(screen.getByRole('button', { name: "Turn on the stream's sound" }))
    expect(getVoiceSettings()).toMatchObject({ streamMuted: false, streamVolume: 0.4 })
  })

  it('moving the slider turns the sound back on', () => {
    render(<StreamSound />)
    fireEvent.click(screen.getByRole('button', { name: "Turn off the stream's sound" }))
    fireEvent.change(screen.getByRole('slider', { name: 'Stream volume' }), {
      target: { value: '70' },
    })
    expect(getVoiceSettings()).toMatchObject({ streamMuted: false, streamVolume: 0.7 })
  })

  it('at volume 0 the button brings the sound back at full', () => {
    render(<StreamSound />)
    fireEvent.change(screen.getByRole('slider', { name: 'Stream volume' }), {
      target: { value: '0' },
    })
    fireEvent.click(screen.getByRole('button', { name: "Turn on the stream's sound" }))
    expect(getVoiceSettings()).toMatchObject({ streamMuted: false, streamVolume: 1 })
  })
})
