// SPDX-License-Identifier: AGPL-3.0-only
import { act, fireEvent, render, renderHook, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ApiError } from '../api/http'
import { emitUserEventForTests } from '../gateway/userLive'
import { reportNotification } from '../notifications/notifications'
import { ReportDialog } from './ReportDialog'
import { resetReportCountsForTests, useOpenReports } from './reportCount'

const settings = { enabled: true } as Parameters<typeof reportNotification>[2]

describe('ReportDialog', () => {
  it('needs a category, then sends the message report with its note', async () => {
    const message = vi.fn().mockResolvedValue({ id: 'r1' })
    const member = vi.fn()
    render(
      <ReportDialog
        communityId="c1"
        communityName="Club"
        subject={{ kind: 'message', messageId: 'm1', author: 'Cem' }}
        onClose={() => {}}
        send={{ message, member }}
      />,
    )
    expect(screen.getByText(/Report a message by Cem to the moderators of Club/)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Send report' }))
    expect(await screen.findByText('Choose what is wrong.')).toBeTruthy()
    expect(message).not.toHaveBeenCalled()
    // Said under the choices, which are marked; the first one has the focus.
    const choices = screen.getByRole('radiogroup', { name: 'What is wrong' })
    expect(choices).toHaveAttribute('aria-invalid', 'true')
    expect(choices).toHaveAccessibleDescription('Choose what is wrong.')
    expect(screen.getAllByRole('radio')[0]).toHaveFocus()

    fireEvent.click(screen.getByRole('radio', { name: /Harassment/ }))
    expect(screen.queryByText('Choose what is wrong.')).toBeNull()
    fireEvent.change(screen.getByLabelText(/Note for the moderators/), {
      target: { value: '  keeps insulting  ' },
    })
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Send report' })))
    expect(message).toHaveBeenCalledWith('c1', 'm1', 'harassment', 'keeps insulting')
    expect(screen.getByText('Thanks for telling us.')).toBeTruthy()
    expect(member).not.toHaveBeenCalled()
  })

  it('reports a member, and shows the server saying it was already reported', async () => {
    const member = vi.fn().mockRejectedValue(new ApiError('You have already reported this.', 409))
    render(
      <ReportDialog
        communityId="c1"
        communityName="Club"
        subject={{ kind: 'member', userId: 'u2', name: 'Cem' }}
        onClose={() => {}}
        send={{ message: vi.fn(), member }}
      />,
    )
    fireEvent.click(screen.getByRole('radio', { name: /Spam/ }))
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Send report' })))
    expect(member).toHaveBeenCalledWith('c1', 'u2', 'spam', undefined)
    expect(screen.getByText('You have already reported this.')).toBeTruthy()
  })
})

describe('report notifications', () => {
  const notice = { community_id: 'c1', community_name: 'Club', open: 1, new: true }

  it('tells a moderator of a new report only while away', () => {
    expect(reportNotification('reports_changed', notice, settings, false)?.title).toBe(
      'New report in Club',
    )
    expect(reportNotification('reports_changed', notice, settings, true)).toBeNull()
    // A report closing is no news.
    expect(
      reportNotification('reports_changed', { ...notice, new: false }, settings, false),
    ).toBeNull()
    expect(
      reportNotification('reports_changed', { ...notice, open: 3 }, settings, false)?.body,
    ).toBe('3 reports are waiting for the moderators.')
  })

  it('tells a reporter theirs was reviewed, in front too; nothing when turned off', () => {
    expect(reportNotification('report_reviewed', notice, settings, true)?.body).toBe(
      'The moderators of Club looked at it. Thank you.',
    )
    expect(
      reportNotification('report_reviewed', notice, { ...settings, enabled: false }, false),
    ).toBeNull()
  })
})

describe('open report counts', () => {
  afterEach(resetReportCountsForTests)

  it('loads for moderators, follows the live event, and is 0 for members', async () => {
    const load = vi.fn().mockResolvedValue(2)
    const { result } = renderHook(() => useOpenReports('c1', true, load))
    await act(async () => {})
    expect(load).toHaveBeenCalledWith('c1')
    expect(result.current).toBe(2)

    act(() => emitUserEventForTests('reports_changed', { community_id: 'c1', open: 5 }))
    expect(result.current).toBe(5)
    act(() => emitUserEventForTests('reports_changed', { community_id: 'c2', open: 9 }))
    expect(result.current).toBe(5)

    const member = vi.fn()
    const { result: theirs } = renderHook(() => useOpenReports('c1', false, member))
    expect(theirs.current).toBe(0)
    expect(member).not.toHaveBeenCalled()
  })
})
