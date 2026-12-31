// SPDX-License-Identifier: AGPL-3.0-only
import { describe, expect, it } from 'vitest'
import { onlyEmoji, parseInline, parseMessage, plainText, wrapSelection, type Node } from './format'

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

  it('two or more lines with a dash, or numbered in order, are a list (ADR 0197)', () => {
    expect(parseMessage('al:\n- süt\n- **un**\ntamam')).toEqual([
      { type: 'paragraph', children: [t('al:')] },
      { type: 'list', items: [[t('süt')], [{ type: 'bold', children: [t('un')] }]] },
      { type: 'paragraph', children: [t('tamam')] },
    ])
    expect(parseMessage('3. üç\n4. dört')).toEqual([
      { type: 'list', start: 3, items: [[t('üç')], [t('dört')]] },
    ])
    // As written: one line alone, numbers out of order, no space, a line, a year.
    for (const plain of [
      '- tamam',
      '1. a\n1. b',
      '-a\n-b',
      '---\n---',
      '2025. a\n2026. b',
      '- \n- ',
    ])
      expect(parseMessage(plain)).toEqual([{ type: 'paragraph', children: [t(plain)] }])
    expect(plainText('- *a*\n- b\n\n2. c\n3. d')).toBe('- a\n- b\n\n2. c\n3. d')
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

describe('community emoji in messages (ADR 0038)', () => {
  const ID = '0b6f6c3e-1d2a-4f5b-9c8d-7e6f5a4b3c2d'

  it('parses <:name:id> and shows it as :name: in previews', () => {
    expect(parseInline(`hi <:cat:${ID}>!`)).toEqual([
      t('hi '),
      { type: 'emoji', name: 'cat', id: ID },
      t('!'),
    ])
    expect(plainText(`hi <:cat:${ID}>`)).toBe('hi :cat:')
    expect(parseInline('<:cat:nope>')).toEqual([t('<:cat:nope>')])
  })

  it('knows a message of only emoji', () => {
    expect(onlyEmoji('😀')).toBe(true)
    expect(onlyEmoji(`👍🏽 <:cat:${ID}>`)).toBe(true)
    expect(onlyEmoji('👨‍👩‍👧')).toBe(true)
    expect(onlyEmoji('❤️')).toBe(true)
    expect(onlyEmoji('hi 😀')).toBe(false)
    expect(onlyEmoji('😀'.repeat(11))).toBe(false)
    expect(onlyEmoji('')).toBe(false)
  })
})

describe('a text made to be hard to read (ADR 0191)', () => {
  it('marks in marks are read ten deep', () => {
    const depth = (nodes: Node[]): number =>
      Math.max(0, ...nodes.map((n) => ('children' in n ? 1 + depth(n.children) : 0)))
    const text = '*'.repeat(20_000)
    expect(depth(parseInline(text))).toBe(10)
    expect(depth(parseInline('**a __b ~~c ||d *e* d|| c~~ b__ a**'))).toBe(5)
  })

  it('an address loses what ends it, however long', () => {
    const start = performance.now()
    for (const end of [')'.repeat(20_000), '.'.repeat(20_000), ').'.repeat(10_000)])
      expect(parseInline(`https://a.example/b${end}`)[0]).toEqual({
        type: 'link',
        url: 'https://a.example/b',
      })
    // It took seconds, more than the square of the length.
    expect(performance.now() - start).toBeLessThan(1000)
    expect(parseInline('https://a.example/b_(c)).')[0]).toEqual({
      type: 'link',
      url: 'https://a.example/b_(c)',
    })
  })
})
