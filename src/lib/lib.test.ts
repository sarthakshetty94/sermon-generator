import { describe, expect, it, vi } from 'vitest'
import { esvQuery, splitEsv } from './bible'
import { ask, createSseParser, KeyNeeded, relayBase } from './btservant'
import { findHeadlines, newsQuery, parseHeadlines } from './news'
import { englishReference, tapVerse, versesOf } from './passage'
import { extractJson, parseNews, parseOutline, parseStory, parseThemes } from './prompts'
import { parseUsfm } from './usfm.js'

describe('parseUsfm', () => {
  it('strips alignment markup', () => {
    const src = `\\id TIT EN_ULT\n\\h Titus\n\\c 1\n\\p\n\\v 1 \\zaln-s |x-strong="G39720" x-content="Παῦλος"\\*\\w Paul|x-occurrence="1" x-occurrences="1"\\w*\\zaln-e\\*,\n\\zaln-s |x-strong="G1"\\*\\w a|x-occurrence="1"\\w*\n\\w servant|x-occurrence="1"\\w*\\zaln-e\\*\n\\ts\\*\n\\v 2 \\w in|x="1"\\w* hope`
    const b = parseUsfm(src)
    expect(b).toMatchObject({ id: 'TIT', name: 'Titus' })
    expect(b.chapters[0]).toEqual([[1, 1, 'Paul, a servant'], [2, 2, 'in hope']])
  })
  it('drops notes, headings and introductions but keeps styled words', () => {
    const src = `\\id GEN\n\\h உ\n\\is Intro\n\\ip Hidden \\xt 1:1\\xt*\n\\c 1\n\\s Heading\n\\p\n\\v 1 He said, “\\it Light,”\\f + \\fr 1.1 \\ft note \\+xt a\\+xt*\\f*\\it* and \\x - \\xo 1:1 \\xt Jn 1\\x*\\wj it \\+tl was\\+tl*\\wj*.\n\\s Next\n\\q1\n\\v 2 one\n\\q2 two \\qs Selah\\qs*`
    expect(parseUsfm(src).chapters[0]).toEqual([
      [1, 1, 'He said, “Light,” and it was.'],
      [2, 2, 'one two Selah'],
    ])
  })
  it('drops the bracketed cross-references of the Hindi IRV', () => {
    const b = parseUsfm('\\id GEN\n\\c 1\n\\v 1 सृष्टि की। \\bdit (इब्रा. 1:10)\\bdit*\n\\v 2 \\bdit अ\\bdit* ब “क।” \\it (मत्ती 8:21, लूका 9:61) \\it*')
    expect(b.chapters[0]).toEqual([[1, 1, 'सृष्टि की।'], [2, 2, 'अ ब “क।”']])
  })
  it('handles bridges and clamps impossible ones', () => {
    const b = parseUsfm('\\id REV\n\\c 1\n\\v 17-18 a\n\\c 2\n\\v 1-9 b\n\\v 2 c')
    expect(b.chapters).toEqual([[[17, 18, 'a']], [[1, 1, 'b'], [2, 2, 'c']]])
  })
})

describe('passages', () => {
  const v = (first: number, last = first) => ({ first, last, text: '' })
  it('selects by tapping', () => {
    const one = tapVerse(null, v(13))
    expect(one).toEqual({ from: 13, to: 13, open: true })
    const both = tapVerse(one, v(35))
    expect(both).toEqual({ from: 13, to: 35, open: false })
    expect(tapVerse(one, v(3))).toMatchObject({ from: 3, to: 13 })
    expect(tapVerse(both, v(20))).toEqual({ from: 20, to: 20, open: true })
    expect(tapVerse(one, v(13))).toBeNull()
    expect(tapVerse(tapVerse(null, v(68, 79)), v(80))).toMatchObject({ from: 68, to: 80 })
  })
  it('includes bridged verses that overlap the range', () => {
    const p = { bible: 'x', book: 'LUK', chapter: 1, from: 70, to: 80 }
    expect(versesOf(p, [v(67), v(68, 79), v(80)])).toHaveLength(2)
    expect(englishReference(p)).toBe('Luke 1:70–80')
  })
})

describe('ESV', () => {
  it('splits numbered text', () => {
    expect(splitEsv('  [1] In the beginning,\n  God [2] The earth ')).toEqual([
      { first: 1, last: 1, text: 'In the beginning, God' },
      { first: 2, last: 2, text: 'The earth' },
    ])
  })
  it('asks for single-chapter books by name', () => {
    expect(esvQuery('JUD', 1)).toBe('Jude')
    expect(esvQuery('LUK', 24)).toBe('Luke 24')
  })
})

describe('BT Servant stream', () => {
  it('parses frames split across chunks', () => {
    const got: unknown[] = []
    const p = createSseParser((e) => got.push(e))
    p.push('data: {"type":"status","mess')
    p.push('age":"hi"}\r\n\r\ndata: nonsense\n\ndata: {"type":"complete","response":{"responses":["x"]}}')
    p.end()
    expect(got).toEqual([
      { type: 'status', message: 'hi' },
      { type: 'complete', response: { responses: ['x'] } },
    ])
  })
  const base = { key: 'k', relayUrl: 'https://r/', userId: 'u', message: 'm', lang: 'en' as const }
  it('returns the reply, explains refusals and keeps the queue moving', async () => {
    const reply = new Response('data: {"type":"complete","response":{"responses":["a","b"]}}\n\n')
    const fetchMock = vi.fn().mockResolvedValueOnce(new Response('', { status: 403 })).mockResolvedValueOnce(reply)
    vi.stubGlobal('fetch', fetchMock)
    const [bad, good] = await Promise.allSettled([ask(base), ask(base)])
    expect(bad).toMatchObject({ status: 'rejected', reason: expect.any(KeyNeeded) })
    expect(good).toEqual({ status: 'fulfilled', value: 'a\n\nb' })
    expect(fetchMock.mock.calls[0][0]).toBe('https://r/api/v1/chat/stream')
    vi.unstubAllGlobals()
  })
  it('returns the answer without waiting for the connection to close', async () => {
    const body = new ReadableStream({
      start: (c) => c.enqueue(new TextEncoder().encode('data: {"type":"complete","response":{"responses":["x"]}}\n\n')),
    })
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(body)))
    await expect(ask(base)).resolves.toBe('x')
    vi.unstubAllGlobals()
  })
  it('only sends the key to a proper address', async () => {
    expect(relayBase('https://r.dev/')).toBe('https://r.dev')
    expect(relayBase('http://localhost:8787')).toBe('http://localhost:8787')
    expect(relayBase('http://r.dev')).toBeNull()
    await expect(ask({ ...base, relayUrl: 'r.dev' })).rejects.toThrow(/not valid/)
  })
  it('reports a stream that stops early', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('data: {"type":"progress","text":"a"}\n\n')))
    await expect(ask(base)).rejects.toThrow(/ended early/)
    vi.unstubAllGlobals()
  })
})

describe('replies', () => {
  it('reads fenced JSON with raw line breaks', () => {
    expect(extractJson('Sure!\n```json\n{"story":"a\nb \\"c\\""}\n```')).toEqual({ story: 'a\nb "c"' })
  })
  it('falls back to plain text', () => {
    expect(parseStory('**The Well**\n\nA man dug.', 'story')).toMatchObject({ title: 'The Well', body: 'A man dug.' })
  })
  it('refuses broken JSON instead of showing it', () => {
    const broken = '{"title":"X","story":"He said "come" and left"}'
    expect(() => parseStory(broken, 'story')).toThrow(/could not be read/)
    expect(() => parseOutline('{"title":"X","points":[{')).toThrow(/could not be read/)
  })
  it('builds missionary details', () => {
    const f = parseStory('{"title":"T","who":"Amy Carmichael","where":"Dohnavur","when":1901,"story":"S","connection":"C"}', 'missionary')
    expect(f).toMatchObject({ meta: 'Amy Carmichael · Dohnavur · 1901', body: 'S', connection: 'C' })
  })
  it('takes links only from the headlines', () => {
    const h = [{ title: 'Real', url: 'https://a.in/1', source: 'a.in', date: '2026-12-20' }]
    const r = '{"choices":[{"number":1,"summary":"s","connection":"c","url":"https://evil"},{"number":9},{"number":1}]}'
    expect(parseNews(r, h)).toMatchObject([{ title: 'Real', link: { url: 'https://a.in/1' } }])
    expect(parseNews('no json', h)).toBeNull()
  })
  it('reads themes and outlines', () => {
    expect(parseThemes('{"themes":["hope","flood relief"]}')).toEqual(['hope', 'flood relief'])
    const o = parseOutline('{"title":"T","main_idea":"M","points":[{"heading":"H","verses":"1-3","explain":"E","apply":"A"}],"closing":"Z"}')
    expect(o).toEqual({ title: 'T', text: 'M\n\n1. H (1-3)\nE\n→ A\n\nZ' })
  })
})

describe('news', () => {
  it('builds a safe query', () => {
    expect(newsQuery(['Forgiveness', 'flood relief', 'aid', 'a"b)c d'], true)).toBe(
      '(forgiveness OR "flood relief" OR "a b c d") sourcelang:english sourcecountry:india',
    )
    expect(newsQuery(['hope'], false)).toBe('hope sourcelang:english')
  })
  it('retries refused and unreadable answers', async () => {
    vi.useFakeTimers()
    const ok = '{"articles":[{"url":"https://a.in/1","title":"T"}]}'
    const mock = vi.fn()
      .mockRejectedValueOnce(new TypeError('blocked'))
      .mockResolvedValueOnce(new Response('{"articles":[{"title":"\\q'))
      .mockResolvedValueOnce(new Response(ok))
    vi.stubGlobal('fetch', mock)
    const found = findHeadlines(['hope'], false)
    await vi.advanceTimersByTimeAsync(60_000)
    expect(await found).toHaveLength(1)
    expect(mock).toHaveBeenCalledTimes(3)
    vi.unstubAllGlobals()
    vi.useRealTimers()
  })
  it('maps, cleans and de-duplicates articles', () => {
    const body = '{"articles":[{"url":"https://a.in/1","title":"Town forgives , rebuilds","seendate":"20261220T101500Z","domain":"a.in"},{"url":"https://b.in/1","title":"Town forgives, rebuilds","domain":"b.in"},{"url":"javascript:x","title":"Bad"}]}'
    expect(parseHeadlines(body)).toEqual([
      { title: 'Town forgives, rebuilds', url: 'https://a.in/1', source: 'a.in', date: '2026-12-20' },
    ])
  })
})
