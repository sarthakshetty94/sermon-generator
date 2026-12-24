import { useState } from 'react'
import { attribution } from '../lib/bible'
import { reference, tapVerse, verseLabel, type Range } from '../lib/passage'
import type { Place } from '../lib/store'
import type { Bible, Passage } from '../lib/types'
import { BiblePicker } from './BiblePicker'
import { Icon } from './icons'
import { useVerses } from './useVerses'

interface Props {
  bibles: Bible[]
  place: Place
  esvKey: string
  onPlace: (p: Place) => void
  onUse: (p: Passage) => void
  onSettings: () => void
}

export function Reader({ bibles, place, esvKey, onPlace, onUse, onSettings }: Props) {
  const [picking, setPicking] = useState(false)
  const [range, setRange] = useState<Range | null>(null)
  const bible = bibles.find((b) => b.id === place.bible) ?? bibles[0]
  const bookIndex = Math.max(0, bible.books.findIndex((b) => b.id === place.book))
  const book = bible.books[bookIndex]
  const { verses, error, needsKey, retry } = useVerses(bible.id, book.id, place.chapter, esvKey)

  const go = (p: Place) => {
    setRange(null)
    onPlace(p)
    window.scrollTo(0, 0)
  }
  const step = (d: 1 | -1) => {
    const chapter = place.chapter + d
    if (chapter >= 1 && chapter <= book.chapters) return go({ ...place, chapter })
    const other = bible.books[bookIndex + d]
    if (other) go({ ...place, book: other.id, chapter: d === 1 ? 1 : other.chapters })
  }
  const first = bookIndex === 0 && place.chapter === 1
  const last = bookIndex === bible.books.length - 1 && place.chapter === book.chapters

  return (
    <div>
      <header className="sticky top-0 z-10 flex items-center gap-1 bg-dusk px-2 py-2 text-on-dusk md:top-14">
        <button className="btn px-3" aria-label="Previous chapter" disabled={first} onClick={() => step(-1)}><Icon name="left" /></button>
        <button className="btn min-w-0 flex-1 bg-white/10 px-3" onClick={() => setPicking(true)}>
          <span className="truncate" lang={bible.lang}>{book.name} {place.chapter}</span>
          <span className="shrink-0 font-normal opacity-80">{bible.short}</span>
          <Icon name="down" size={18} />
        </button>
        <button className="btn px-3" aria-label="Next chapter" disabled={last} onClick={() => step(1)}><Icon name="right" /></button>
      </header>

      <article className="mx-auto max-w-2xl px-4 pt-6 pb-40">
        {!verses && !error && <p className="text-soft" role="status">Opening {book.name} {place.chapter}…</p>}
        {error && (
          <div className="card p-5" role="alert">
            <p>{error}</p>
            <button className="btn-main mt-4" onClick={needsKey ? onSettings : retry}>{needsKey ? 'Open Settings' : 'Try again'}</button>
          </div>
        )}
        {verses && (
          <>
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
              <p className="text-soft">Tap the first verse, then the last.</p>
              <button className="btn-quiet" onClick={() => setRange({ from: verses[0].first, to: verses[verses.length - 1].last, open: false })}>Whole chapter</button>
            </div>
            <div className="scripture font-serif text-xl" lang={bible.lang}>
              {verses.map((v) => {
                const on = !!range && v.last >= range.from && v.first <= range.to
                return (
                  <span key={v.first} role="button" tabIndex={0} aria-pressed={on} onClick={() => setRange(tapVerse(range, v))}
                    onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setRange(tapVerse(range, v)) } }}
                    className={`cursor-pointer rounded box-decoration-clone px-0.5 py-1 ${on ? 'bg-glow' : ''}`}>
                    <sup className="mr-1 font-sans text-xs font-semibold text-soft">{verseLabel(v)}</sup>
                    {v.text}{' '}
                  </span>
                )
              })}
            </div>
            <p className="mt-8 text-sm text-soft">{attribution(bible)}</p>
          </>
        )}
      </article>

      {range && verses && (
        <div className="fixed inset-x-0 bottom-[calc(4.25rem+env(safe-area-inset-bottom))] z-20 px-3 pb-2 md:bottom-0 md:pb-5">
          <div className="mx-auto flex max-w-2xl items-center gap-2 rounded-full bg-dusk p-2 pl-5 text-on-dusk shadow-lg">
            <span className="min-w-0 flex-1 truncate font-semibold" lang={bible.lang}>{reference({ ...place, book: book.id, ...range }, bible)}</span>
            <button className="btn px-3" aria-label="Clear selection" onClick={() => setRange(null)}><Icon name="close" size={20} /></button>
            <button className="btn-lamp shrink-0" onClick={() => onUse({ bible: bible.id, book: book.id, chapter: place.chapter, from: range.from, to: range.to })}>Use passage</button>
          </div>
        </div>
      )}
      {picking && <BiblePicker bibles={bibles} place={{ ...place, book: book.id }} onPick={go} onClose={() => setPicking(false)} />}
    </div>
  )
}
