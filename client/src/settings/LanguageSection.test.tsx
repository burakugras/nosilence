// SPDX-License-Identifier: AGPL-3.0-only
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { setLanguage } from '../i18n'
import { LanguageSection } from './LanguageSection'

const saveLocale = vi.fn()
vi.mock('../api/profile', () => ({ saveLocale: (l: string) => saveLocale(l) }))

describe('the language section (ADR 0084)', () => {
  afterEach(() => setLanguage('en'))

  it('each language in itself; a choice switches at once and is kept on the account', async () => {
    const onChange = vi.fn()
    saveLocale.mockResolvedValue({ id: 'me', locale: 'tr' })
    render(<LanguageSection onChange={onChange} />)
    expect(screen.getByRole('radio', { name: /English/ })).toBeChecked()
    for (const name of ['Deutsch', 'Türkçe', 'Русский'])
      expect(screen.getByRole('radio', { name: new RegExp(name) })).not.toBeChecked()

    fireEvent.click(screen.getByRole('radio', { name: /Türkçe/ }))
    expect(await screen.findByRole('heading', { name: 'Dil' })).toBeInTheDocument()
    expect(screen.getByRole('radio', { name: /Türkçe/ })).toBeChecked()
    await waitFor(() => expect(onChange).toHaveBeenCalledWith({ id: 'me', locale: 'tr' }))
    expect(saveLocale).toHaveBeenCalledWith('tr')
  })

  it('a failed save says so, and the language still changes here', async () => {
    saveLocale.mockRejectedValue(new Error('offline'))
    render(<LanguageSection onChange={vi.fn()} />)
    fireEvent.click(screen.getByRole('radio', { name: /Deutsch/ }))
    expect(
      // The language comes as a file of its own: on a busy machine not within a second.
      await screen.findByText(
        /Die Sprache konnte nicht gespeichert werden/,
        {},
        { timeout: 5_000 },
      ),
    ).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Sprache' })).toBeInTheDocument()
  })
})
