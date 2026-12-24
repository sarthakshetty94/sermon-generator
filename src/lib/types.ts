export type LangCode = 'en' | 'ta' | 'ml' | 'hi'

export interface BookInfo {
  id: string
  name: string
  chapters: number
}

export interface Bible {
  id: string
  short: string
  name: string
  lang: LangCode
  langName: string
  license: string
  books: BookInfo[]
}

export interface Verse {
  first: number
  last: number
  text: string
}

/** A verse range inside one chapter. The text itself is never stored with it. */
export interface Passage {
  bible: string
  book: string
  chapter: number
  from: number
  to: number
}

export type FinderKind = 'story' | 'missionary' | 'news'

export interface Finding {
  id: string
  kind: FinderKind
  title: string
  /** Short line under the title: type of story, or who / where / when. */
  meta: string
  body: string
  connection: string
  link?: { url: string; source: string; date: string }
}

export interface Sermon {
  id: string
  title: string
  passage: Passage | null
  outline: string
  notes: string
  findings: Finding[]
  updated: number
}
