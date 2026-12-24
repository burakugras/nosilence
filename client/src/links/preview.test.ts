// SPDX-License-Identifier: AGPL-3.0-only
import { describe, expect, it } from 'vitest'
import { firstLink, readCard, saysNothing } from './preview'

describe('which link (ADR 0041)', () => {
  it('the first https link, outside code and spoilers', () => {
    expect(firstLink('see https://a.example/x and https://b.example')).toBe('https://a.example/x')
    expect(firstLink('**bold https://a.example**')).toBe('https://a.example')
    expect(firstLink('http://plain.example only')).toBeUndefined()
    expect(firstLink('`https://code.example` then https://ok.example')).toBe('https://ok.example')
    expect(firstLink('||https://hidden.example|| https://shown.example')).toBe(
      'https://shown.example',
    )
    expect(firstLink('```\nhttps://block.example\n```')).toBeUndefined()
    expect(firstLink('no links')).toBeUndefined()
  })
})

describe('reading a card from a page', () => {
  const page = (head: string) => `<!doctype html><html><head>${head}</head><body>x</body></html>`

  it('Open Graph first, with the picture made absolute', () => {
    const card = readCard(
      page(`<title>Fallback</title>
        <meta property="og:title" content="  Catan:   the rules ">
        <meta property="og:description" content="Ten minutes">
        <meta property="og:site_name" content="Games">
        <meta property="og:image" content="/img/c.png">`),
      'https://www.example.org/catan',
    )
    expect(card).toEqual({
      title: 'Catan: the rules',
      description: 'Ten minutes',
      site: 'Games',
      image: 'https://www.example.org/img/c.png',
    })
  })

  it("the page's own title and description, the host as the site", () => {
    expect(
      readCard(
        page('<title>Plain page</title><meta name="description" content="About it">'),
        'https://www.example.org/',
      ),
    ).toEqual({
      title: 'Plain page',
      description: 'About it',
      site: 'example.org',
      image: undefined,
    })
  })

  it('no title, no card; long text cut; only https pictures; no scripts run', () => {
    expect(readCard(page('<meta name="description" content="x">'), 'https://e.org/')).toBeNull()
    const long = 'a'.repeat(400)
    const card = readCard(
      page(
        `<meta property="og:title" content="${long}"><meta property="og:image" content="http://e.org/p.png"><script>window.ran = true</script>`,
      ),
      'https://e.org/',
    )
    expect([...card!.title]).toHaveLength(200)
    expect(card!.image).toBeUndefined()
    expect((window as unknown as { ran?: boolean }).ran).toBeUndefined()
  })
})

describe('a card that says nothing', () => {
  it("only the site's name, without a line or a picture: no card", () => {
    expect(saysNothing({ title: 'Reddit', site: 'reddit.com' }, 'https://www.reddit.com/r/x')).toBe(
      true,
    )
    expect(saysNothing({ title: 'X', site: 'x.com' }, 'https://x.com/github')).toBe(true)
    expect(saysNothing({ title: 'GitHub', site: 'GitHub' }, 'https://github.com/')).toBe(true)
    expect(
      saysNothing(
        { title: 'Reddit', description: 'The front page', site: 'reddit.com' },
        'https://reddit.com',
      ),
    ).toBe(false)
    expect(
      saysNothing(
        { title: 'Discord - Wikipedia', site: 'en.wikipedia.org' },
        'https://en.wikipedia.org/wiki/Discord',
      ),
    ).toBe(false)
  })
})
