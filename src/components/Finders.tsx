import { useEffect, useRef, useState } from 'react'
import { ask, KeyNeeded } from '../lib/btservant'
import { findHeadlines } from '../lib/news'
import { englishReference, passageText, reference, versesOf } from '../lib/passage'
import { missionaryPrompt, newsPrompt, parseNews, parseStory, parseThemes, storyPrompt, themesPrompt, type PromptPassage } from '../lib/prompts'
import { DEFAULT_RELAY, installId, type Settings } from '../lib/store'
import type { Bible, FinderKind, Finding, Passage } from '../lib/types'
import { FindingView } from './FindingView'
import { useVerses } from './useVerses'

const CARDS: { kind: FinderKind; title: string; hint: string; action: string; note?: string }[] = [
  { kind: 'story', title: 'Story', hint: 'An illustration that opens up the passage, told for reading aloud.', action: 'Find a story' },
  { kind: 'news', title: 'Current affairs', hint: 'Headlines from the last two weeks that touch the same themes.', action: 'Find current affairs', note: 'Chosen from headlines only. Read the full report before you use it.' },
  { kind: 'missionary', title: 'Missionary story', hint: 'A true account from the life of a missionary.', action: 'Find a missionary story', note: 'Written by AI from memory. Check names, dates and details before preaching.' },
]

interface CardState {
  busy: boolean
  status: string
  error: string
  /** The BT Servant key that was missing or refused, if that was the problem. */
  badKey: string | null
  /** Themes to search by hand when the news service fails. */
  search: string
  results: Finding[]
}
const EMPTY: CardState = { busy: false, status: '', error: '', badKey: null, search: '', results: [] }

interface Props {
  passage: Passage
  bible: Bible
  settings: Settings
  added: Finding[]
  onToggle: (f: Finding) => void
  onSettings: () => void
  onRead: () => void
}

/** Mounted with key={passageKey}, so a new passage starts with empty cards. */
export function Finders({ passage, bible, settings, added, onToggle, onSettings, onRead }: Props) {
  const chapter = useVerses(passage.bible, passage.book, passage.chapter, settings.esvKey)
  const [cards, setCards] = useState<Record<FinderKind, CardState>>({ story: EMPTY, news: EMPTY, missionary: EMPTY })
  const abort = useRef<AbortController | null>(null)
  const seen = useRef<Record<FinderKind, string[]>>({ story: [], news: [], missionary: [] })
  useEffect(() => {
    const controller = new AbortController()
    abort.current = controller
    return () => controller.abort(new DOMException('Passage changed', 'AbortError'))
  }, [])

  const verses = chapter.verses ? versesOf(passage, chapter.verses) : null

  const find = async (kind: FinderKind) => {
    const signal = abort.current?.signal
    if (!verses || !signal) return
    const patch = (p: Partial<CardState>) => {
      if (!signal.aborted) setCards((c) => ({ ...c, [kind]: { ...c[kind], ...p } }))
    }
    patch({ busy: true, status: 'Waiting for BT Servant…', error: '', badKey: null, search: '' })
    const p: PromptPassage = { reference: englishReference(passage), text: passageText(verses), lang: bible.lang }
    const send = (message: string) =>
      ask({
        key: settings.btsKey, relayUrl: settings.relayUrl || DEFAULT_RELAY, userId: installId(), message, lang: bible.lang, signal,
        onStatus: (status) => patch({ status }),
      })
    try {
      let results: Finding[]
      if (kind === 'news') {
        const themes = parseThemes(await send(themesPrompt(p)))
        if (!themes.length) throw new Error('BT Servant did not suggest any themes to search for. Try again.')
        patch({ status: `Searching the news for ${themes.join(', ')}…`, search: themes.slice(0, 3).join(' OR ') })
        const used = new Set(seen.current.news)
        const headlines = (await findHeadlines(themes, settings.indiaNews, signal)).filter((h) => !used.has(h.title)).slice(0, 30)
        if (!headlines.length) throw new Error('No recent headlines matched the themes of this passage.')
        patch({ status: 'Choosing the best fit…' })
        const chosen = parseNews(await send(newsPrompt(p, headlines)), headlines)
        if (!chosen) throw new Error('BT Servant’s reply could not be read. Try again.')
        if (!chosen.length) throw new Error('None of the recent headlines suited this passage.')
        results = chosen
      } else {
        const prompt = kind === 'story' ? storyPrompt : missionaryPrompt
        results = [parseStory(await send(prompt(p, seen.current[kind])), kind)]
      }
      seen.current[kind].push(...results.map((r) => r.title).filter(Boolean))
      patch({ busy: false, status: '', search: '', results })
    } catch (e) {
      patch({ busy: false, status: '', error: (e as Error).message, badKey: e instanceof KeyNeeded ? settings.btsKey : null })
    }
  }

  return (
    <div className="mx-auto max-w-2xl px-4 pt-6 pb-28">
      <section>
        <h1 className="font-serif text-3xl leading-tight font-semibold" lang={bible.lang}>{reference(passage, bible)}</h1>
        {chapter.error ? (
          <div className="mt-3" role="alert">
            <p className="text-warn">{chapter.error}</p>
            <button className="btn-quiet mt-2" onClick={chapter.needsKey ? onSettings : chapter.retry}>{chapter.needsKey ? 'Open Settings' : 'Try again'}</button>
          </div>
        ) : (
          <p className="scripture mt-2 line-clamp-3 font-serif text-soft" lang={bible.lang}>{verses?.map((v) => v.text).join(' ')}</p>
        )}
        <button className="btn mt-1 -ml-5 text-link" onClick={onRead}>Change passage</button>
      </section>
      <div className="mt-4 space-y-4">
        {CARDS.map((card) => {
          const s = cards[card.kind]
          const needsKey = s.badKey === settings.btsKey
          // Once the key has been changed, the old complaint no longer applies.
          const error = s.badKey !== null && !needsKey ? '' : s.error
          return (
            <section key={card.kind} className="card p-5" aria-label={card.title} aria-busy={s.busy}>
              <h2 className="text-lg font-semibold">{card.title}</h2>
              {!s.results.length && <p className="mt-1 text-soft">{card.hint}</p>}
              <div className="divide-y divide-line">
                {s.results.map((f) => {
                  const isAdded = added.some((a) => a.id === f.id)
                  return (
                    <div key={f.id} className="py-4">
                      <FindingView finding={f} lang={bible.lang} />
                      <button className={`${isAdded ? 'btn-quiet' : 'btn-lamp'} mt-4`} aria-pressed={isAdded} onClick={() => onToggle(f)}>
                        {isAdded ? 'Added. Tap to remove' : 'Add to sermon'}
                      </button>
                    </div>
                  )
                })}
              </div>
              {card.note && s.results.length > 0 && <p className="mb-4 text-sm text-soft">{card.note}</p>}
              {s.busy && (
                <p className="mt-4 flex items-center gap-3" role="status">
                  <span className="lamp-pulse size-3 shrink-0 rounded-full bg-lamp" /> {s.status}
                </p>
              )}
              {error && (
                <div className="mt-4" role="alert">
                  <p className="text-warn">{error}</p>
                  {s.search && (
                    <a className="btn -ml-5 underline underline-offset-2" target="_blank" rel="noreferrer" href={`https://news.google.com/search?q=${encodeURIComponent(s.search + ' when:14d')}`}>
                      Search Google News for these themes
                    </a>
                  )}
                </div>
              )}
              {!s.busy && (
                <button className={`${s.results.length ? 'btn-quiet' : 'btn-main'} mt-4`} disabled={!verses} onClick={() => (needsKey ? onSettings() : void find(card.kind))}>
                  {needsKey ? 'Open Settings' : error ? 'Try again' : s.results.length ? 'Find another' : card.action}
                </button>
              )}
            </section>
          )
        })}
      </div>
    </div>
  )
}
