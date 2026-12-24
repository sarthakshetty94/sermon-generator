import { useEffect, useRef, useState } from 'react'
import { attribution } from '../lib/bible'
import { ask, KeyNeeded } from '../lib/btservant'
import { englishReference, passageText, reference, versesOf } from '../lib/passage'
import { outlinePrompt, parseOutline } from '../lib/prompts'
import { sermonText } from '../lib/share'
import { DEFAULT_RELAY, installId, type Settings } from '../lib/store'
import type { Bible, Sermon } from '../lib/types'
import { FindingView } from './FindingView'
import { useVerses } from './useVerses'

interface Props {
  sermon: Sermon
  saved: Sermon[]
  bibles: Bible[]
  settings: Settings
  onChange: (id: string, change: (s: Sermon) => Sermon) => void
  onNew: () => void
  onOpen: (s: Sermon) => void
  onDelete: (s: Sermon) => void
  onSettings: () => void
  onRead: () => void
  notify: (message: string) => void
}

/** Text area that grows with its content, so it also prints in full. */
function GrowingText({ value, onChange, ...rest }: { value: string; onChange: (v: string) => void; id: string; placeholder?: string; lang?: string }) {
  return (
    <div className="grid">
      <div aria-hidden="true" className="invisible col-start-1 row-start-1 px-3 py-2 leading-relaxed whitespace-pre-wrap break-words">{value + '\n\n'}</div>
      <textarea {...rest} value={value} onChange={(e) => onChange(e.target.value)} className="field col-start-1 row-start-1 resize-none overflow-hidden leading-relaxed" />
    </div>
  )
}

export function SermonSheet({ sermon, saved, bibles, settings, onChange, onNew, onOpen, onDelete, onSettings, onRead, notify }: Props) {
  const p = sermon.passage
  const bible = bibles.find((b) => b.id === p?.bible)
  const lang = bible?.lang ?? 'en'
  const chapter = useVerses(p?.bible ?? '', p?.book ?? '', p?.chapter ?? 0, settings.esvKey)
  const verses = p && chapter.verses ? versesOf(p, chapter.verses) : []
  const [draft, setDraft] = useState({ busy: false, status: '', error: '', needsKey: false })
  const abort = useRef<AbortController | null>(null)
  useEffect(() => {
    const controller = new AbortController()
    abort.current = controller
    return () => controller.abort(new DOMException('Sermon closed', 'AbortError'))
  }, [])

  const update = (change: Partial<Sermon>) => onChange(sermon.id, (s) => ({ ...s, ...change }))

  const draftOutline = async () => {
    const signal = abort.current?.signal
    if (!p || !bible || !verses.length || !signal) return
    if (sermon.outline.trim() && !confirm('Replace the outline you have now?')) return
    setDraft({ busy: true, status: 'Waiting for BT Servant…', error: '', needsKey: false })
    try {
      const reply = await ask({
        key: settings.btsKey, relayUrl: settings.relayUrl || DEFAULT_RELAY, userId: installId(), lang, signal,
        message: outlinePrompt({ reference: englishReference(p), text: passageText(verses), lang }),
        onStatus: (status) => !signal.aborted && setDraft((d) => ({ ...d, status })),
      })
      if (signal.aborted) return
      const outline = parseOutline(reply)
      onChange(sermon.id, (s) => ({ ...s, outline: outline.text, title: s.title || outline.title }))
      setDraft({ busy: false, status: '', error: '', needsKey: false })
    } catch (e) {
      if (!signal.aborted) setDraft({ busy: false, status: '', error: (e as Error).message, needsKey: e instanceof KeyNeeded })
    }
  }

  const copy = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text)
      notify('Sermon copied')
    } catch {
      notify('Copying is blocked in this browser')
    }
  }
  const share = async () => {
    const text = sermonText(sermon, bible, verses)
    if (!navigator.share) return copy(text)
    try {
      await navigator.share({ title: sermon.title || (p ? reference(p, bible) : 'Sermon'), text })
    } catch (e) {
      if ((e as Error).name !== 'AbortError') await copy(text)
    }
  }

  const others = saved.filter((s) => s.id !== sermon.id)
  const label = (s: Sermon) => s.title.trim() || (s.passage ? reference(s.passage, bibles.find((b) => b.id === s.passage?.bible)) : 'Untitled sermon')

  return (
    <div className="mx-auto max-w-2xl px-4 pt-6 pb-28">
      <label className="no-print text-sm font-semibold text-soft" htmlFor="title">Sermon title</label>
      <input id="title" lang={lang} className="w-full border-b border-line bg-transparent py-2 font-serif text-3xl font-semibold placeholder:text-soft/60" placeholder="Untitled sermon" value={sermon.title} onChange={(e) => update({ title: e.target.value })} />

      <section className="mt-6">
        {p && bible ? (
          <>
            <h2 className="text-lg font-semibold" lang={lang}>{reference(p, bible)} <span className="font-normal text-soft">{bible.short}</span></h2>
            {chapter.error && <p className="mt-2 text-warn" role="alert">{chapter.error}</p>}
            <p className="scripture mt-2 font-serif text-lg" lang={lang}>{passageText(verses)}</p>
            {verses.length > 0 && <p className="mt-2 text-xs text-soft">{attribution(bible)}</p>}
          </>
        ) : (
          <div className="card p-5">
            <p>Start by choosing a passage from the Bible.</p>
            <button className="btn-main mt-4" onClick={onRead}>Choose a passage</button>
          </div>
        )}
      </section>

      <section className={`mt-8 ${sermon.outline.trim() ? '' : 'no-print'}`}>
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg font-semibold"><label htmlFor="outline">Outline</label></h2>
          {p && !draft.busy && <button className="btn-quiet no-print" disabled={!verses.length} onClick={() => (draft.needsKey ? onSettings() : void draftOutline())}>{draft.needsKey ? 'Open Settings' : 'Draft an outline'}</button>}
        </div>
        {draft.busy && <p className="mb-3 flex items-center gap-3" role="status"><span className="lamp-pulse size-3 shrink-0 rounded-full bg-lamp" /> {draft.status}</p>}
        {draft.error && <p className="mb-3 text-warn" role="alert">{draft.error}</p>}
        <GrowingText id="outline" lang={lang} value={sermon.outline} onChange={(outline) => update({ outline })} placeholder="Write your own, or draft one and make it yours." />
      </section>

      {sermon.findings.length > 0 && (
        <section className="mt-8">
          <h2 className="text-lg font-semibold">Illustrations</h2>
          <div className="divide-y divide-line">
            {sermon.findings.map((f) => (
              <div key={f.id} className="py-5">
                <FindingView finding={f} lang={lang} />
                <button className="btn no-print -ml-5 text-warn" onClick={() => update({ findings: sermon.findings.filter((x) => x.id !== f.id) })}>Remove</button>
              </div>
            ))}
          </div>
        </section>
      )}

      <section className={`mt-8 ${sermon.notes.trim() ? '' : 'no-print'}`}>
        <h2 className="mb-2 text-lg font-semibold"><label htmlFor="notes">My notes</label></h2>
        <GrowingText id="notes" value={sermon.notes} onChange={(notes) => update({ notes })} />
      </section>

      <div className="no-print mt-6 flex flex-wrap gap-2">
        <button className="btn-main" onClick={() => void share()}>Share</button>
        <button className="btn-quiet" onClick={() => void copy(sermonText(sermon, bible, verses))}>Copy</button>
        <button className="btn-quiet" onClick={() => print()}>Print</button>
        <button className="btn-quiet" onClick={onNew}>New sermon</button>
      </div>
      <p className="no-print mt-3 text-sm text-soft">Saved on this device as you type.</p>

      {others.length > 0 && (
        <section className="no-print mt-10">
          <h2 className="text-lg font-semibold">Saved sermons</h2>
          <ul className="mt-2 divide-y divide-line">
            {others.map((s) => (
              <li key={s.id} className="flex items-center gap-2 py-1">
                <button className="min-h-14 min-w-0 flex-1 text-left" onClick={() => onOpen(s)}>
                  <span className="block truncate font-semibold">{label(s)}</span>
                  <span className="text-sm text-soft">{new Date(s.updated).toLocaleDateString()}</span>
                </button>
                <button className="btn px-3 text-warn" aria-label={`Delete ${label(s)}`} onClick={() => confirm(`Delete “${label(s)}”? This cannot be undone.`) && onDelete(s)}>Delete</button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  )
}
