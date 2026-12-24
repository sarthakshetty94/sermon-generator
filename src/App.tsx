import { useCallback, useEffect, useRef, useState } from 'react'
import { Finders } from './components/Finders'
import { Icon } from './components/icons'
import { Reader } from './components/Reader'
import { SermonSheet } from './components/SermonSheet'
import { SettingsPage } from './components/SettingsPage'
import { loadBibles } from './lib/bible'
import { passageKey } from './lib/passage'
import { deleteSermon, getSermon, hasContent, listSermons, loadCurrentId, loadPlace, loadSettings, newSermon, saveCurrentId, savePlace, saveSermon, saveSettings, type Place } from './lib/store'
import type { Bible, Finding, Passage, Sermon } from './lib/types'

const TABS = [
  { id: 'read', label: 'Bible' },
  { id: 'find', label: 'Find' },
  { id: 'sermon', label: 'Sermon' },
  { id: 'settings', label: 'Settings' },
] as const
type Tab = (typeof TABS)[number]['id']

export function App() {
  const [tab, setTab] = useState<Tab>('read')
  const [bibles, setBibles] = useState<Bible[] | null>(null)
  const [loadError, setLoadError] = useState('')
  const [settings, setSettings] = useState(loadSettings)
  const [place, setPlace] = useState(loadPlace)
  const [sermon, setSermon] = useState<Sermon | null>(null)
  const latest = useRef<Sermon | null>(null)
  const [unsaved, setUnsaved] = useState(false)
  const [saved, setSaved] = useState<Sermon[]>([])
  const [toast, setToast] = useState('')
  const toastTimer = useRef(0)

  const notify = useCallback((message: string) => {
    setToast(message)
    clearTimeout(toastTimer.current)
    toastTimer.current = window.setTimeout(() => setToast(''), 3500)
  }, [])

  const load = useCallback(() => {
    loadBibles().then(
      (b) => {
        setBibles(b)
        setLoadError('')
      },
      (e: Error) => setLoadError(e.message),
    )
  }, [])

  useEffect(() => {
    load()
    const id = loadCurrentId()
    const open = id ? getSermon(id) : Promise.resolve(undefined)
    open.catch(() => undefined).then((s) => setSermon(s ?? newSermon()))
    listSermons().then(setSaved, () => undefined)
  }, [load])

  // Other tabs and the installed app share the same storage, so pick up newer copies.
  const channel = useRef<BroadcastChannel | null>(null)
  useEffect(() => {
    const refresh = () =>
      listSermons().then((list) => {
        setSaved(list)
        const newer = list.find((s) => s.id === latest.current?.id && s.updated > latest.current.updated)
        if (newer) {
          latest.current = newer
          setSermon(newer)
        }
      }, () => undefined)
    const visible = () => document.visibilityState === 'visible' && void refresh()
    const bc = new BroadcastChannel('emmaus')
    channel.current = bc
    bc.onmessage = () => void refresh()
    document.addEventListener('visibilitychange', visible)
    return () => {
      bc.close()
      channel.current = null
      document.removeEventListener('visibilitychange', visible)
    }
  }, [])
  useEffect(() => saveSettings(settings), [settings])

  const persist = useCallback(
    (s: Sermon) => {
      saveCurrentId(s.id)
      saveSermon(s).then(
        () => {
          setUnsaved(false)
          channel.current?.postMessage('saved')
        },
        () => setUnsaved(true),
      )
      setSaved((list) => [s, ...list.filter((x) => x.id !== s.id)])
    },
    [],
  )

  const change = (id: string, edit: (s: Sermon) => Sermon) => {
    if (sermon?.id !== id) return
    // Two edits can arrive before a render, so always build on the newest copy.
    const next = { ...edit(latest.current ?? sermon), updated: Date.now() }
    latest.current = next
    setSermon(next)
    persist(next)
  }
  useEffect(() => {
    latest.current = sermon
  }, [sermon])

  const open = (s: Sermon) => {
    setSermon(s)
    saveCurrentId(s.id)
    window.scrollTo(0, 0)
  }
  const show = (t: Tab) => {
    setTab(t)
    window.scrollTo(0, 0)
  }
  const goTo = (p: Place) => {
    setPlace(p)
    savePlace(p)
  }

  const choosePassage = (passage: Passage) => {
    const same = sermon?.passage?.book === passage.book && sermon.passage.chapter === passage.chapter
    if (sermon && (same || !sermon.passage || !hasContent(sermon))) {
      change(sermon.id, (s) => ({ ...s, passage }))
    } else {
      const fresh = newSermon(passage)
      setSermon(fresh)
      persist(fresh)
      notify(unsaved ? 'Started a new sermon. The last one could not be saved, so copy it before you close the app.' : 'Started a new sermon. The last one is saved.')
    }
    show('find')
  }

  const toggle = (f: Finding) => {
    if (!sermon) return
    change(sermon.id, (s) => ({
      ...s,
      findings: s.findings.some((x) => x.id === f.id) ? s.findings.filter((x) => x.id !== f.id) : [...s.findings, f],
    }))
  }

  if (!bibles || !sermon) {
    return (
      <main className="grid min-h-dvh place-items-center bg-dusk p-6 text-center text-on-dusk">
        <div>
          <img src={import.meta.env.BASE_URL + 'icon.svg'} alt="" className="mx-auto size-24" />
          <p className="mt-4 font-serif text-3xl">Emmaus</p>
          {loadError && (
            <div role="alert" className="mt-4">
              <p>{loadError}</p>
              <button className="btn-lamp mt-4" onClick={load}>Try again</button>
            </div>
          )}
        </div>
      </main>
    )
  }

  const passage = sermon.passage
  const bible = bibles.find((b) => b.id === passage?.bible)
  const toSettings = () => show('settings')

  return (
    <div className="min-h-dvh">
      <nav className="no-print fixed inset-x-0 bottom-0 z-30 border-t border-line bg-card pb-[env(safe-area-inset-bottom)] md:sticky md:top-0 md:bottom-auto md:border-t-0 md:border-b" aria-label="Main">
        <div className="mx-auto flex max-w-3xl items-center">
          <span className="hidden flex-1 pl-4 font-serif text-xl font-semibold md:block">Emmaus</span>
          {TABS.map((t) => (
            <button key={t.id} onClick={() => show(t.id)} aria-current={tab === t.id ? 'page' : undefined}
              className={`flex min-h-[4.25rem] flex-1 flex-col items-center justify-center gap-0.5 text-xs font-semibold md:min-h-14 md:flex-none md:flex-row md:gap-2 md:px-4 md:text-sm ${tab === t.id ? 'text-ink' : 'text-soft'}`}>
              <span className={`rounded-full px-4 py-0.5 md:px-1 ${tab === t.id ? 'bg-lamp text-[#17232e]' : ''}`}><Icon name={t.id === 'settings' ? 'settings' : t.id} size={22} /></span>
              {t.label}
              {t.id === 'sermon' && sermon.findings.length > 0 && <span className="sr-only">, {sermon.findings.length} illustrations</span>}
            </button>
          ))}
        </div>
      </nav>

      <main>
        {tab === 'read' && <Reader bibles={bibles} place={place} esvKey={settings.esvKey} onPlace={goTo} onUse={choosePassage} onSettings={toSettings} />}
        {/* Stays mounted so a search keeps running while other tabs are open. */}
        <div hidden={tab !== 'find'}>
          {passage && bible ? (
            <Finders key={sermon.id + passageKey(passage)} passage={passage} bible={bible} settings={settings} added={sermon.findings} onToggle={toggle} onSettings={toSettings} onRead={() => show('read')} />
          ) : (
            <div className="mx-auto max-w-2xl px-4 pt-10">
              <h1 className="font-serif text-3xl font-semibold">Choose a passage first</h1>
              <p className="mt-2 text-soft">Then find a story, current affairs and a missionary account to go with it.</p>
              <button className="btn-main mt-5" onClick={() => show('read')}>Open the Bible</button>
            </div>
          )}
        </div>
        <div hidden={tab !== 'sermon'}>
          <SermonSheet key={sermon.id} sermon={sermon} saved={saved} bibles={bibles} settings={settings} unsaved={unsaved} notify={notify} onChange={change}
            onNew={() => open(newSermon())} onOpen={open} onSettings={toSettings} onRead={() => show('read')}
            onDelete={(s) => void deleteSermon(s.id).then(() => setSaved((list) => list.filter((x) => x.id !== s.id)))} />
        </div>
        {tab === 'settings' && <SettingsPage settings={settings} onChange={(c) => setSettings((s) => ({ ...s, ...c }))} />}
      </main>

      <div aria-live="polite" className="no-print pointer-events-none fixed inset-x-0 bottom-28 z-40 flex justify-center px-4">
        {toast && <p className="rounded-full bg-dusk px-5 py-3 text-on-dusk shadow-lg">{toast}</p>}
      </div>
    </div>
  )
}
