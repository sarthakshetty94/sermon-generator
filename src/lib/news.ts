export interface Headline {
  title: string
  url: string
  source: string
  /** ISO date, e.g. 2026-12-20 */
  date: string
}

const ENDPOINT = 'https://api.gdeltproject.org/api/v2/doc/doc'
/** GDELT allows one request every five seconds. */
const GAP_MS = 5500

/** GDELT rejects very short words and punctuation; phrases need quotes. */
export function newsQuery(themes: string[], india: boolean): string {
  const terms = themes
    .map((t) => t.replace(/[^\p{L}\p{N}\s-]/gu, ' ').replace(/\s+/g, ' ').trim().toLowerCase())
    .filter((t) => t.length >= 4)
    .slice(0, 5)
    .map((t) => (/[\s-]/.test(t) ? `"${t}"` : t))
  const any = terms.length > 1 ? `(${terms.join(' OR ')})` : (terms[0] ?? '')
  return `${any} sourcelang:english${india ? ' sourcecountry:india' : ''}`
}

export function parseHeadlines(body: string): Headline[] {
  // GDELT occasionally leaves raw control characters inside strings.
  // eslint-disable-next-line no-control-regex
  const data = JSON.parse(body.replace(/[\u0000-\u001f]+/g, ' ')) as {
    articles?: { url?: string; title?: string; seendate?: string; domain?: string }[]
  }
  const seen = new Set<string>()
  const out: Headline[] = []
  for (const a of data.articles ?? []) {
    const title = (a.title ?? '').replace(/\s+/g, ' ').replace(/ ([,.:;!?%])/g, '$1').trim()
    const key = title.toLowerCase()
    if (!title || !a.url || !/^https?:\/\//.test(a.url) || seen.has(key)) continue
    seen.add(key)
    const d = /^(\d{4})(\d{2})(\d{2})/.exec(a.seendate ?? '')
    out.push({ title, url: a.url, source: a.domain ?? '', date: d ? `${d[1]}-${d[2]}-${d[3]}` : '' })
  }
  return out
}

const wait = (ms: number, signal?: AbortSignal) =>
  new Promise<void>((resolve, reject) => {
    const timer = setTimeout(resolve, ms)
    signal?.addEventListener('abort', () => {
      clearTimeout(timer)
      reject(signal.reason)
    })
  })

let last = 0

async function request(query: string, signal?: AbortSignal): Promise<Headline[]> {
  const params = new URLSearchParams({
    query,
    mode: 'artlist',
    format: 'json',
    maxrecords: '40',
    timespan: '14d',
    sort: 'hybridrel',
  })
  for (let attempt = 0; attempt < 4; attempt++) {
    const pause = last + GAP_MS * (attempt + 1) - Date.now()
    if (last && pause > 0) await wait(pause, signal)
    last = Date.now()
    try {
      const res = await fetch(`${ENDPOINT}?${params}`, {
        signal: AbortSignal.any([AbortSignal.timeout(30_000), ...(signal ? [signal] : [])]),
      })
      const body = await res.text()
      if (res.ok && body.trim() === '') return []
      if (res.ok && body.trimStart().startsWith('{')) return parseHeadlines(body)
    } catch {
      // Refused, timed out or unreadable: try again unless the user moved on.
      signal?.throwIfAborted()
    }
  }
  throw new Error('The news service is busy or unreachable. Try again in a minute.')
}

export async function findHeadlines(themes: string[], india: boolean, signal?: AbortSignal) {
  const local = await request(newsQuery(themes, india), signal)
  if (local.length >= 5 || !india) return local
  // Too little from Indian sources: widen to the world.
  const world = await request(newsQuery(themes, false), signal).catch((e) => {
    if (local.length) return []
    throw e
  })
  const urls = new Set(local.map((h) => h.url))
  return [...local, ...world.filter((h) => !urls.has(h.url))]
}
