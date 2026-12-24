import { useEffect, useState } from 'react'
import { EsvKeyNeeded, loadChapter } from '../lib/bible'
import type { Verse } from '../lib/types'

export interface ChapterState {
  verses: Verse[] | null
  error: string
  needsKey: boolean
  retry: () => void
}

/** Loads one chapter; a late answer for an earlier chapter is ignored. */
export function useVerses(bible: string, book: string, chapter: number, esvKey: string): ChapterState {
  const [attempt, setAttempt] = useState(0)
  const key = [bible, book, chapter, bible === 'esv' ? esvKey : '', attempt].join('|')
  const [state, setState] = useState<{ key: string; verses: Verse[] | null; error: string; needsKey: boolean }>()
  useEffect(() => {
    if (!book) return
    let live = true
    loadChapter(bible, book, chapter, esvKey).then(
      (verses) => live && setState({ key, verses, error: '', needsKey: false }),
      (e: Error) => live && setState({ key, verses: null, error: e.message, needsKey: e instanceof EsvKeyNeeded }),
    )
    return () => {
      live = false
    }
  }, [bible, book, chapter, esvKey, key])
  const current = state?.key === key ? state : { verses: null, error: '', needsKey: false }
  return { verses: current.verses, error: current.error, needsKey: current.needsKey, retry: () => setAttempt((n) => n + 1) }
}
