// SPDX-License-Identifier: AGPL-3.0-only
import { fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { MessageText } from './MessageText'

const opened: string[] = []
vi.mock('../platform', () => ({
  apiOrigin: '',
  openLink: (url: string) => opened.push(url),
}))

describe('drawing a formatted message (ADR 0035)', () => {
  beforeEach(() => {
    opened.length = 0
  })

  it('HTML in a message stays text', () => {
    const { container } = render(
      <MessageText
        text={'<img src=x onerror=alert(1)> **<b>kalın</b>**'}
        names={[]}
        everyone={null}
      />,
    )
    expect(container.querySelector('img')).toBeNull()
    expect(container.querySelector('b')).toBeNull()
    expect(container.querySelector('strong')).toHaveTextContent('<b>kalın</b>')
  })

  it('a link opens outside the app; a mention inside bold is still a mention', () => {
    render(
      <MessageText text="**@ayse** bak https://example.com/a." names={['ayse']} everyone={null} />,
    )
    expect(screen.getByText('@ayse')).toHaveClass('mention')
    const link = screen.getByRole('link', { name: 'https://example.com/a' })
    expect(link).toHaveAttribute('rel', 'noopener noreferrer nofollow')
    fireEvent.click(link)
    expect(opened).toEqual(['https://example.com/a'])
  })

  it('a mentioned person shows by display name, with the @username on hover (ADR 0068)', () => {
    render(
      <MessageText
        text="@AYSE ve @cem bak, @nobody"
        mentioned={[
          { username: 'ayse', display_name: 'Ayşe Kaya' },
          { username: 'cem', display_name: 'cem' },
        ]}
        everyone={null}
      />,
    )
    expect(screen.getByText('@Ayşe Kaya')).toHaveAttribute('title', '@AYSE')
    expect(screen.getByText('@cem')).not.toHaveAttribute('title')
    expect(screen.queryByText('@nobody')).toBeNull()
  })

  it('a spoiler is hidden until selected; a code block keeps its marks', () => {
    const { container } = render(
      <MessageText text={'||sır||\n```\n**not bold**\n```'} names={[]} everyone={null}>
        <span className="edited"> (edited)</span>
      </MessageText>,
    )
    const spoiler = screen.getByRole('button', { name: 'Spoiler, select to show' })
    fireEvent.keyDown(spoiler, { key: 'Enter' })
    expect(screen.queryByRole('button', { name: /Spoiler/ })).toBeNull()
    expect(container.querySelector('.spoiler.shown')).toHaveTextContent('sır')
    expect(container.querySelector('pre code')).toHaveTextContent('**not bold**')
    // "(edited)" follows the last block.
    expect(container.querySelector('.message-text')?.lastElementChild).toHaveClass('edited')
  })

  it('an invite to this server opens in the app (ADR 0199)', () => {
    const path = `/invite?token=${'a'.repeat(43)}`
    render(<MessageText text={window.location.origin + path} everyone={null} />)
    fireEvent.click(screen.getByRole('link'))
    expect(opened).toEqual([])
    expect(window.location.pathname + window.location.search).toBe(path)
  })
})
