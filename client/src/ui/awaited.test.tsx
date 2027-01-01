// SPDX-License-Identifier: AGPL-3.0-only
import { fireEvent, render, screen } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import { Awaited } from './Awaited'
import { Slider } from './Slider'

it('shows the shape while waiting, and another try once it did not come, never both', () => {
  const again = vi.fn()
  const { rerender, container } = render(<Awaited failed={false} again={again} kind="people" />)
  expect(container.querySelector('.skeleton')).not.toBeNull()
  expect(screen.queryByRole('button')).toBeNull()

  rerender(<Awaited failed again={again} kind="people" />)
  expect(container.querySelector('.skeleton')).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
  expect(again).toHaveBeenCalledOnce()
})

it('a slider says how far along it is, within its ends', () => {
  const at = (value: number) => {
    const { unmount } = render(<Slider min={1} max={3} value={value} readOnly />)
    const said = screen.getByRole('slider').style.getPropertyValue('--at')
    unmount()
    return Number(said)
  }
  expect([at(1), at(2), at(3), at(9)]).toEqual([0, 0.5, 1, 1])
})
