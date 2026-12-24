import { useEffect, useRef, useState } from 'react'
import { englishName, isOldTestament } from '../lib/books'
import type { Place } from '../lib/store'
import type { Bible } from '../lib/types'
import { Icon } from './icons'

interface Props {
  bibles: Bible[]
  place: Place
  onPick: (place: Place) => void
  onClose: () => void
}

export function BiblePicker({ bibles, place, onPick, onClose }: Props) {
  const ref = useRef<HTMLDialogElement>(null)
  const [bibleId, setBibleId] = useState(place.bible)
  const [bookId, setBookId] = useState<string | null>(null)
  const [search, setSearch] = useState('')
  useEffect(() => ref.current?.showModal(), [])

  const bible = bibles.find((b) => b.id === bibleId) ?? bibles[0]
  const book = bible.books.find((b) => b.id === bookId)
  const wanted = search.trim().toLowerCase()
  const shown = bible.books.filter((b) => !wanted || `${b.name} ${englishName(b.id)}`.toLowerCase().includes(wanted))
  const missing = 66 - bible.books.length
  const groups = [
    { label: 'Old Testament', books: shown.filter((b) => isOldTestament(b.id)) },
    { label: 'New Testament', books: shown.filter((b) => !isOldTestament(b.id)) },
  ].filter((g) => g.books.length)

  return (
    <dialog ref={ref} className="sheet" aria-label="Choose a chapter" onClose={onClose} onClick={(e) => e.target === ref.current && ref.current.close()}>
      <div className="flex h-full flex-col">
        <div className="flex items-center justify-between gap-2 px-4 pt-3">
          {book ? (
            <button className="btn -ml-3 px-3" onClick={() => setBookId(null)}><Icon name="left" size={20} /> Books</button>
          ) : (
            <h2 className="text-lg font-semibold">Choose a chapter</h2>
          )}
          <button className="btn -mr-3 px-3" aria-label="Close" onClick={() => ref.current?.close()}><Icon name="close" /></button>
        </div>
        <div className="flex shrink-0 gap-2 overflow-x-auto px-4 py-2" role="group" aria-label="Bible">
          {bibles.map((b) => (
            <button key={b.id} lang={b.lang} aria-pressed={b.id === bible.id} onClick={() => setBibleId(b.id)}
              className={`btn shrink-0 border px-4 ${b.id === bible.id ? 'border-dusk bg-dusk text-on-dusk' : 'border-line bg-card'}`}>
              {b.short}
            </button>
          ))}
        </div>
        <div className="flex-1 overflow-y-auto px-4 pb-8">
          {book ? (
            <>
              <h3 className="py-3 font-serif text-2xl" lang={bible.lang}>{book.name}</h3>
              <div className="grid grid-cols-5 gap-2 sm:grid-cols-8">
                {Array.from({ length: book.chapters }, (_, i) => i + 1).map((n) => {
                  const here = place.bible === bible.id && place.book === book.id && place.chapter === n
                  return (
                    <button key={n} aria-current={here || undefined} className={`min-h-12 rounded-xl border text-lg tabular-nums ${here ? 'border-lamp bg-glow' : 'border-line bg-card'}`}
                      onClick={() => { onPick({ bible: bible.id, book: book.id, chapter: n }); ref.current?.close() }}>
                      {n}
                    </button>
                  )
                })}
              </div>
            </>
          ) : (
            <>
              <input className="field my-2" type="search" placeholder="Find a book" aria-label="Find a book" value={search} onChange={(e) => setSearch(e.target.value)} />
              {bookId && <p className="py-2 text-soft">{englishName(bookId)} is not in this Bible yet. Choose another book.</p>}
              {groups.map((g) => (
                <section key={g.label}>
                  <h3 className="pt-4 pb-2 text-sm font-semibold text-soft">{g.label}</h3>
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                    {g.books.map((b) => (
                      <button key={b.id} lang={bible.lang} onClick={() => setBookId(b.id)}
                        className={`min-h-12 rounded-xl border px-3 py-2 text-left leading-snug ${b.id === place.book ? 'border-lamp bg-glow' : 'border-line bg-card'}`}>
                        {b.name}
                      </button>
                    ))}
                  </div>
                </section>
              ))}
              {groups.length === 0 && <p className="py-4 text-soft">No book matches “{search}”.</p>}
              {missing > 0 && !wanted && (
                <p className="pt-4 text-sm text-soft">{missing} books are not yet published in the {bible.short}.</p>
              )}
            </>
          )}
        </div>
      </div>
    </dialog>
  )
}
