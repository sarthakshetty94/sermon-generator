import { englishName } from './books'
import type { Bible, Passage, Verse } from './types'

const range = (p: Passage) => (p.from === p.to ? `${p.from}` : `${p.from}–${p.to}`)

/** Reference in the Bible's own language, e.g. "லூக்கா 24:13–35". */
export function reference(p: Passage, bible?: Bible): string {
  const name = bible?.books.find((b) => b.id === p.book)?.name ?? englishName(p.book)
  return `${name} ${p.chapter}:${range(p)}`
}

export const englishReference = (p: Passage) => `${englishName(p.book)} ${p.chapter}:${range(p)}`

export const passageKey = (p: Passage) => [p.bible, p.book, p.chapter, p.from, p.to].join('.')

export const versesOf = (p: Passage, verses: Verse[]) =>
  verses.filter((v) => v.last >= p.from && v.first <= p.to)

export const verseLabel = (v: Verse) => (v.first === v.last ? `${v.first}` : `${v.first}–${v.last}`)

export const passageText = (verses: Verse[]) =>
  verses.map((v) => `${verseLabel(v)} ${v.text}`).join(' ')

export interface Range {
  from: number
  to: number
}

/** Tap a verse to start, tap another to extend, tap once more to start again. */
export function tapVerse(current: Range | null, verse: Verse): Range | null {
  if (!current) return { from: verse.first, to: verse.last }
  const single = current.from === verse.first && current.to === verse.last
  if (single) return null
  const isOneVerse = current.from === current.to
  const inside = verse.first >= current.from && verse.last <= current.to
  if (inside || !isOneVerse) {
    // A finished range: the next tap starts over.
    return { from: verse.first, to: verse.last }
  }
  return { from: Math.min(current.from, verse.first), to: Math.max(current.to, verse.last) }
}
