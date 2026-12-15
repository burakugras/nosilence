// SPDX-License-Identifier: AGPL-3.0-only
import { act, fireEvent, render, screen } from '@testing-library/react'
import { useState, type FormEvent } from 'react'
import { describe, expect, it } from 'vitest'
import { Field } from '../components/Field'
import { collect, nameError } from '../validation'
import { useSubmit } from './useSubmit'

function Form() {
  const [name, setName] = useState('')
  const [note, setNote] = useState('')
  const { errors, run } = useSubmit()
  function submit(e: FormEvent) {
    e.preventDefault()
    void run(
      collect({ note: note ? undefined : 'Write a note.', name: nameError(name, 32) }),
      async () => {},
    )
  }
  return (
    <form onSubmit={submit} noValidate>
      <Field
        label="Name"
        value={name}
        onChange={(e) => setName(e.target.value)}
        error={errors.name}
      />
      <Field
        label="Note"
        value={note}
        onChange={(e) => setNote(e.target.value)}
        error={errors.note}
      />
      <button type="submit">Save</button>
    </form>
  )
}

describe('useSubmit (ADR 0104)', () => {
  it('a wrong field takes the focus: the first one in the form', async () => {
    render(<Form />)
    const save = screen.getByRole('button', { name: 'Save' })
    save.focus()
    await act(async () => fireEvent.click(save))
    expect(screen.getByLabelText('Name')).toHaveFocus()

    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Oyun' } })
    save.focus()
    await act(async () => fireEvent.click(save))
    expect(screen.getByLabelText('Note')).toHaveFocus()
  })
})
