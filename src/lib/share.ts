import { attribution } from './bible'
import { passageText, reference } from './passage'
import type { Bible, Sermon, Verse } from './types'

/** The whole sermon sheet as plain text, for copying and sharing. */
export function sermonText(s: Sermon, bible: Bible | undefined, verses: Verse[]): string {
  const blocks: string[] = []
  if (s.title.trim()) blocks.push(s.title.trim())
  if (s.passage) {
    blocks.push(`${reference(s.passage, bible)}${bible ? ` (${bible.short})` : ''}\n${passageText(verses)}`.trim())
  }
  if (s.outline.trim()) blocks.push(s.outline.trim())
  for (const f of s.findings) {
    blocks.push(
      [f.title, f.meta, f.body, f.connection, f.link && `${f.link.source}, ${f.link.date}\n${f.link.url}`]
        .filter(Boolean)
        .join('\n'),
    )
  }
  if (s.notes.trim()) blocks.push(s.notes.trim())
  if (s.passage && bible && verses.length) blocks.push(attribution(bible))
  return blocks.join('\n\n')
}
