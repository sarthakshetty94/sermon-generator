import { createStore, del, get, set, values } from 'idb-keyval'
import type { Passage, Sermon } from './types'

export interface Settings {
  btsKey: string
  esvKey: string
  relayUrl: string
  indiaNews: boolean
}

export const DEFAULT_RELAY: string =
  import.meta.env.VITE_RELAY_URL ?? 'https://emmaus-relay.selvabenz.workers.dev'

const DEFAULTS: Settings = { btsKey: '', esvKey: '', relayUrl: '', indiaNews: true }

function read<T>(key: string): T | null {
  try {
    return JSON.parse(localStorage.getItem(key) ?? 'null') as T | null
  } catch {
    return null
  }
}

function write(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value))
  } catch {
    // Private browsing or full storage: the value simply lasts for this visit.
  }
}

export const loadSettings = (): Settings => ({ ...DEFAULTS, ...read<Partial<Settings>>('emmaus.settings') })
export const saveSettings = (s: Settings) => write('emmaus.settings', s)

export type Place = Pick<Passage, 'bible' | 'book' | 'chapter'>
export const loadPlace = (): Place =>
  read<Place>('emmaus.place') ?? { bible: 'ult', book: 'LUK', chapter: 24 }
export const savePlace = (p: Place) => write('emmaus.place', p)

export const loadCurrentId = () => read<string>('emmaus.current')
export const saveCurrentId = (id: string) => write('emmaus.current', id)

let sessionId = ''
/** Random id for this installation; BT Servant keeps one queue per user id. */
export function installId(): string {
  const saved = read<string>('emmaus.install')
  if (saved) return saved
  sessionId ||= `emmaus-${crypto.randomUUID()}`
  write('emmaus.install', sessionId)
  return sessionId
}

const db = () => createStore('emmaus', 'sermons')
let store: ReturnType<typeof db> | null = null
const sermons = () => (store ??= db())

export const newSermon = (passage: Passage | null = null): Sermon => ({
  id: crypto.randomUUID(),
  title: '',
  passage,
  outline: '',
  notes: '',
  findings: [],
  updated: Date.now(),
})

export const hasContent = (s: Sermon) =>
  Boolean(s.title.trim() || s.outline.trim() || s.notes.trim() || s.findings.length)

export const saveSermon = (s: Sermon) => set(s.id, s, sermons())
export const getSermon = (id: string) => get<Sermon>(id, sermons())
export const deleteSermon = (id: string) => del(id, sermons())
export const listSermons = async () =>
  (await values<Sermon>(sermons())).sort((a, b) => b.updated - a.updated)
