// SPDX-License-Identifier: AGPL-3.0-only
import { act, fireEvent, render, screen, within } from '@testing-library/react'
import type { VideoTrack } from 'livekit-client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { OnlineMember } from '../gateway/types'
import { VoicePanel } from '../layout/VoicePanel'
import { endCall, startCall } from './call'
import { reportCall, resetControlsForTests } from './callState'
import {
  endCamera,
  focusCamera,
  reportCamera,
  reportCameraVideos,
  resetCamera,
  setCameraHandler,
  toggleCamera,
  useCamera,
} from './camera'
import { resetScreenShare, useScreenShare, watchScreen } from './screenShare'
import { VoiceCards } from './VoiceCards'
import { renderHook } from '@testing-library/react'

/** A stand-in for a LiveKit video: what was attached to it. */
function fakeVideo() {
  const attached: HTMLMediaElement[] = []
  const track = {
    attach: (el: HTMLMediaElement) => {
      attached.push(el)
      return el
    },
    detach: (el: HTMLMediaElement) => {
      attached.splice(attached.indexOf(el), 1)
      return el
    },
  }
  return { track: track as unknown as VideoTrack, attached }
}

const person = (id: string, display_name: string): OnlineMember => ({
  id,
  display_name,
  voice_channel_id: 'v1',
  avatar: null,
  status: 'online',
  status_text: null,
  status_expires_at: null,
})

afterEach(() => {
  act(() => {
    resetCamera()
    resetScreenShare()
  })
})

describe('the camera in the call (ADR 0044)', () => {
  it('turns on and off through the call, and says why it could not', async () => {
    const asked: boolean[] = []
    setCameraHandler(async (on) => {
      asked.push(on)
      reportCamera(on)
    })
    const { result } = renderHook(() => useCamera())
    await act(toggleCamera)
    expect(result.current.on).toBe(true)
    await act(toggleCamera)
    expect(asked).toEqual([true, false])
    expect(result.current.on).toBe(false)

    setCameraHandler(async () => {
      throw Object.assign(new Error('no'), { name: 'NotAllowedError' })
    })
    await act(toggleCamera)
    expect(result.current.problem).toBe('The camera is not allowed. Check the permission.')
    expect(result.current.busy).toBe(false)

    // The call ended: off again, the next call starts with it off.
    act(() => {
      reportCamera(true)
      endCamera()
    })
    expect(result.current.on).toBe(false)
    expect(result.current.problem).toBeNull()
  })

  it('a large video and a watched screen take turns over the chat', () => {
    const a = fakeVideo()
    const camera = renderHook(() => useCamera())
    const share = renderHook(() => useScreenShare())
    act(() => {
      reportCameraVideos({ a: a.track })
      watchScreen('b')
    })
    act(() => focusCamera('a'))
    expect(camera.result.current.focused).toBe('a')
    expect(share.result.current.watching).toBeNull()

    // The camera goes off: the large video closes.
    act(() => reportCameraVideos({}))
    expect(camera.result.current.focused).toBeNull()
  })

  it('shows a camera live on its card, mirrored only for the user; a click shows it large', () => {
    const me = fakeVideo()
    const ayse = fakeVideo()
    act(() => reportCameraVideos({ me: me.track, a: ayse.track }))
    const { result } = renderHook(() => useCamera())
    render(
      <VoiceCards
        people={[person('c', 'Cem'), person('me', 'Burak'), person('a', 'Ayşe')]}
        speaking={[]}
        currentUserId="me"
      />,
    )
    const cards = within(screen.getByRole('list', { name: 'In the call' })).getAllByRole('listitem')
    // Those with a camera come first; Cem shows his avatar.
    expect(cards[2]).toHaveTextContent('Cem')
    expect(cards[2].querySelector('video')).toBeNull()
    expect(me.attached).toHaveLength(1)
    expect(me.attached[0]).toHaveClass('mirrored')
    expect(ayse.attached[0]).not.toHaveClass('mirrored')

    fireEvent.click(screen.getByRole('button', { name: "Show Ayşe's camera large" }))
    expect(result.current.focused).toBe('a')
    fireEvent.click(screen.getByRole('button', { name: 'Close the large video' }))
    expect(result.current.focused).toBeNull()

    // Ayşe turns her camera off: the video is let go, her avatar is back.
    act(() => reportCameraVideos({ me: me.track }))
    expect(ayse.attached).toHaveLength(0)
    expect(screen.queryByRole('button', { name: "Show Ayşe's camera large" })).toBeNull()
  })

  it('the voice panel has a camera button once the call is encrypted', async () => {
    let on = false
    setCameraHandler(async (next) => {
      on = next
      reportCamera(next)
    })
    render(
      <aside className="sidebar">
        <VoicePanel />
      </aside>,
    )
    act(() =>
      startCall({
        kind: 'channel',
        communityId: 'c1',
        communityName: 'Ekip',
        channel: { id: 'v1', name: 'General', kind: 'voice' as const, capacity: 8 },
        join: { url: 'ws://livekit', token: 't', room: 'v1', identity: 'u1' },
        startedAt: 0,
      }),
    )
    expect(screen.queryByRole('button', { name: 'Turn on camera' })).toBeNull()
    act(() => reportCall({ status: { state: 'secured', epoch: 1, members: ['u1'], code: '1' } }))
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Turn on camera' })))
    expect(on).toBe(true)
    const off = screen.getByRole('button', { name: 'Turn off camera' })
    expect(off).toHaveAttribute('aria-pressed', 'true')
    act(endCall)
    resetControlsForTests()
  })
})

vi.mock('../sounds/sounds', () => ({ play: () => {} }))
