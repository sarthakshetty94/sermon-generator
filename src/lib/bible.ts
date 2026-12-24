import { CANON, englishName } from './books'
import type { Bible, Passage, Verse } from './types'

const BASE = import.meta.env.BASE_URL + 'bibles/'
const CACHE = 'emmaus-bibles-v1'

export const ESV: Bible = {
  id: 'esv',
  short: 'ESV',
  name: 'English Standard Version',
  lang: 'en',
  langName: 'English',
  license: '© Crossway',
  books: CANON.map(([id, name, chapters]) => ({ id, name, chapters })),
}

export const ESV_COPYRIGHT =
  'Scripture quotations are from the ESV® Bible (The Holy Bible, English Standard Version®), © 2001 by Crossway, a publishing ministry of Good News Publishers. Used by permission. All rights reserved.'

/** Attribution line that must travel with quoted text. */
export function attribution(bible: Bible): string {
  if (bible.id === 'esv') return `${ESV_COPYRIGHT} (www.esv.org)`
  return `${bible.name}, ${bible.license}`
}

/** Answers from the device when possible and refreshes the copy in the background. */
async function cachedJson<T>(url: string): Promise<T> {
  const cache = typeof caches === 'undefined' ? null : await caches.open(CACHE).catch(() => null)
  const refresh = async () => {
    const res = await fetch(url)
    if (!res.ok) throw new Error('This part of the Bible could not be loaded.')
    await cache?.put(url, res.clone()).catch(() => undefined)
    return res
  }
  const hit = await cache?.match(url)
  if (hit) {
    void refresh().catch(() => undefined)
    return hit.json()
  }
  try {
    return await (await refresh()).json()
  } catch (error) {
    if (!navigator.onLine) throw new Error('You are offline and this book has not been opened before.', { cause: error })
    throw error
  }
}

export async function loadBibles(): Promise<Bible[]> {
  const bundled = await cachedJson<Bible[]>(BASE + 'index.json')
  return [bundled[0], ESV, ...bundled.slice(1)]
}

type BookFile = { chapters: [number, number, string][][] }
const books = new Map<string, Promise<BookFile>>()
const esvChapters = new Map<string, Promise<Verse[]>>()

/** Remembers a promise, but forgets it again if it fails so a retry can work. */
function remember<T>(map: Map<string, Promise<T>>, key: string, load: () => Promise<T>): Promise<T> {
  let entry = map.get(key)
  if (!entry) {
    entry = load()
    map.set(key, entry)
    entry.catch(() => map.delete(key))
  }
  return entry
}

export class EsvKeyNeeded extends Error {
  constructor(message = 'Add your free ESV API key in Settings to read the ESV.') {
    super(message)
  }
}

export async function loadChapter(
  bible: string,
  book: string,
  chapter: number,
  esvKey: string,
): Promise<Verse[]> {
  if (bible === 'esv') {
    if (!esvKey) throw new EsvKeyNeeded()
    // Memory only: ESV text is never written to disk.
    return remember(esvChapters, `${esvKey}.${book}.${chapter}`, () => fetchEsv(book, chapter, esvKey))
  }
  const file = await remember(books, `${bible}/${book}`, () =>
    cachedJson<BookFile>(`${BASE}${bible}/${book}.json`),
  )
  return (file.chapters[chapter - 1] ?? []).map(([first, last, text]) => ({ first, last, text }))
}

export const loadPassageChapter = (p: Passage, esvKey: string) =>
  loadChapter(p.bible, p.book, p.chapter, esvKey)

export function esvQuery(book: string, chapter: number): string {
  const single = CANON.find((b) => b[0] === book)?.[2] === 1
  return single ? englishName(book) : `${englishName(book)} ${chapter}`
}

async function fetchEsv(book: string, chapter: number, key: string): Promise<Verse[]> {
  const query = new URLSearchParams({
    q: esvQuery(book, chapter),
    'include-passage-references': 'false',
    'include-verse-numbers': 'true',
    'include-first-verse-numbers': 'true',
    'include-footnotes': 'false',
    'include-headings': 'false',
    'include-short-copyright': 'false',
    'include-selahs': 'true',
    'indent-poetry': 'false',
    'indent-paragraphs': '0',
  })
  let res: Response
  try {
    res = await fetch(`https://api.esv.org/v3/passage/text/?${query}`, {
      headers: { Authorization: `Token ${key}` },
      cache: 'no-store',
    })
  } catch {
    throw new Error('The ESV needs an internet connection.')
  }
  if (res.status === 401 || res.status === 403)
    throw new EsvKeyNeeded('Your ESV API key was not accepted. Check it in Settings.')
  if (res.status === 429) throw new Error('The ESV service is busy. Try again in a minute.')
  if (!res.ok) throw new Error(`The ESV service answered with an error (${res.status}).`)
  const data = (await res.json()) as { passages?: string[] }
  const verses = splitEsv(data.passages?.[0] ?? '')
  if (verses.length === 0) throw new Error('The ESV service returned no text for this chapter.')
  return verses
}

/** "[1] In the beginning… [2] The earth…" -> verses */
export function splitEsv(text: string): Verse[] {
  const parts = text.split(/\[(\d+)\]/)
  const verses: Verse[] = []
  for (let i = 1; i < parts.length; i += 2) {
    const n = Number(parts[i])
    verses.push({ first: n, last: n, text: parts[i + 1].replace(/\s+/g, ' ').trim() })
  }
  return verses
}
