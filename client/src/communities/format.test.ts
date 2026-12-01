// SPDX-License-Identifier: AGPL-3.0-only
import { describe, expect, it } from 'vitest'
import { parseInline, parseMessage, plainText, wrapSelection } from './format'

const t = (text: string) => ({ type: 'text', text })

describe('message formatting (ADR 0035)', () => {
  it('bold, italic, underline, strike, code and spoiler', () => {
    expect(parseInline('a **b** c')).toEqual([
      t('a '),
      { type: 'bold', children: [t('b')] },
      t(' c'),
    ])
    expect(parseInline('*i* _j_')).toEqual([
      { type: 'italic', children: [t('i')] },
      t(' '),
      { type: 'italic', children: [t('j')] },
    ])
    expect(parseInline('__u__ ~~s~~')).toEqual([
      { type: 'underline', children: [t('u')] },
      t(' '),
      { type: 'strike', children: [t('s')] },
    ])
    expect(parseInline('`**x**` ||gizli||')).toEqual([
      { type: 'code', text: '**x**' },
      t(' '),
      { type: 'spoiler', children: [t('gizli')] },
    ])
  })

  it('marks nest; an unclosed mark stays as it is', () => {
    expect(parseInline('**kalın *ve italik***')).toEqual([
      {
        type: 'bold',
        children: [t('kalın '), { type: 'italic', children: [t('ve italik')] }],
      },
    ])
    expect(parseInline('2 * 3 = 6, a ** b')).toEqual([t('2 * 3 = 6, a ** b')])
    expect(parseInline('**açık')).toEqual([t('**açık')])
  })

  it('snake_case_names and a backslash keep their marks', () => {
    expect(parseInline('my_file_name.txt')).toEqual([t('my_file_name.txt')])
    expect(parseInline('\\*not italic\\*')).toEqual([t('*not italic*')])
  })

  it('addresses become links, without the punctuation after them', () => {
    expect(parseInline('bak: https://example.com/a?b=1.')).toEqual([
      t('bak: '),
      { type: 'link', url: 'https://example.com/a?b=1' },
      t('.'),
    ])
    expect(parseInline('(https://tr.wikipedia.org/wiki/Ankara_(il))')).toEqual([
      t('('),
      { type: 'link', url: 'https://tr.wikipedia.org/wiki/Ankara_(il)' },
      t(')'),
    ])
    expect(parseInline('**https://example.com**')).toEqual([
      { type: 'bold', children: [{ type: 'link', url: 'https://example.com' }] },
    ])
    // Only web addresses: no other schemes, no hidden links.
    expect(parseInline('javascript:alert(1) [x](https://a.b)')).toEqual([
      t('javascript:alert(1) [x]('),
      { type: 'link', url: 'https://a.b' },
      t(')'),
    ])
  })

  it('code blocks keep everything inside; quotes are lines starting with >', () => {
    expect(parseMessage('önce\n```js\nconst a = **1**\n```\nsonra')).toEqual([
      { type: 'paragraph', children: [t('önce')] },
      { type: 'codeblock', language: 'js', text: 'const a = **1**' },
      { type: 'paragraph', children: [t('sonra')] },
    ])
    expect(parseMessage('```tek satır```')).toEqual([
      { type: 'codeblock', language: null, text: 'tek satır' },
    ])
    expect(parseMessage('> alıntı\n> **iki**\ncevap')).toEqual([
      { type: 'quote', children: [t('alıntı\n'), { type: 'bold', children: [t('iki')] }] },
      { type: 'paragraph', children: [t('cevap')] },
    ])
    expect(parseMessage('a > b')).toEqual([{ type: 'paragraph', children: [t('a > b')] }])
  })

  it('previews lose the marks and keep spoilers hidden', () => {
    expect(plainText('**Merhaba** ||sır|| `kod` https://a.b')).toBe(
      'Merhaba (spoiler) kod https://a.b',
    )
  })

  it('Ctrl+B and friends wrap the selection, or unwrap it', () => {
    expect(wrapSelection('a word b', 2, 6, '**')).toEqual({
      value: 'a **word** b',
      start: 4,
      end: 8,
    })
    expect(wrapSelection('a **word** b', 4, 8, '**')).toEqual({
      value: 'a word b',
      start: 2,
      end: 6,
    })
    expect(wrapSelection('ab', 1, 1, '*')).toEqual({ value: 'a**b', start: 2, end: 2 })
  })
})
