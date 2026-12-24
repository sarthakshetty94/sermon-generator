import type { Headline } from './news'
import type { Finding, LangCode } from './types'

export interface PromptPassage {
  /** English reference, unambiguous for the model. */
  reference: string
  text: string
  lang: LangCode
}

const LANGUAGE: Record<LangCode, string> = {
  en: 'English',
  ta: 'Tamil (தமிழ்)',
  ml: 'Malayalam (മലയാളം)',
  hi: 'Hindi (हिन्दी)',
}

/** Long chapters are shortened; the reference still names the whole passage. */
const MAX_TEXT = 9000

function intro(p: PromptPassage) {
  const text = p.text.length > MAX_TEXT ? p.text.slice(0, MAX_TEXT) + ' …' : p.text
  return `I am a preacher preparing a sermon on ${p.reference}.

Passage text:
"""
${text}
"""

The passage text above is everything you need, so do not look up any resources or tools.`
}

const format = (p: PromptPassage, shape: string) =>
  `Write every value in ${LANGUAGE[p.lang]}. Reply with only one JSON object, no introduction, no closing remark and no follow-up question, in exactly this shape:
${shape}`

const avoid = (titles: string[]) =>
  titles.length ? `\nI already have these, so choose something different: ${titles.join('; ')}.` : ''

export const storyPrompt = (p: PromptPassage, used: string[]) => `${intro(p)}

Give me one sermon illustration, a story that opens up the main point of this passage. It may be a true story from history or ordinary life, a well-known parable or folk tale, or a story you write yourself. Say honestly in "type" which it is; never present an invented story as true. It should suit a congregation of all ages, be told in 150 to 250 words ready to be read aloud, and not be a retelling of the Bible passage.${avoid(used)}

${format(p, '{"title": "...", "type": "true story | parable | folk tale | written for this sermon", "story": "...", "connection": "two or three sentences linking the story to the passage"}')}`

export const missionaryPrompt = (p: PromptPassage, used: string[]) => `${intro(p)}

Give me one true account from the life of a Christian missionary, from any century or country, that illustrates the main point of this passage. Use only a well-documented person and event that you are confident really happened. Do not invent quotations, dates or details; leave out anything you are unsure of. Tell it in 150 to 250 words ready to be read aloud.${avoid(used)}

${format(p, '{"title": "...", "who": "name of the missionary", "where": "place", "when": "year or period", "story": "...", "connection": "two or three sentences linking the account to the passage"}')}`

export const themesPrompt = (p: PromptPassage) => `${intro(p)}

I want to find recent news reports that connect with this passage. Give me five English search terms, each one or two common words that newspapers really use for present-day events touching the themes of the passage (for example "reconciliation", "refugees", "flood relief"). No Bible names and no theological terms.

Reply with only one JSON object and nothing else: {"themes": ["...", "...", "...", "...", "..."]}`

export const newsPrompt = (p: PromptPassage, headlines: Headline[]) => `${intro(p)}

Here are recent news headlines, numbered:
${headlines.map((h, i) => `${i + 1}. ${h.title} (${h.source}, ${h.date})`).join('\n')}

Choose up to three that would best serve as a current-affairs illustration for this passage. Prefer ones with human weight, avoid party politics, gossip, sport results and advertising, and choose fewer or none if they do not fit. You know only the headline, so do not add facts about the event that the headline does not state.

${format(p, '{"choices": [{"number": 1, "summary": "one sentence saying what the headline reports", "connection": "two or three sentences on how a preacher can connect it to the passage"}]}')}`

export const outlinePrompt = (p: PromptPassage) => `${intro(p)}

Draft a simple expository sermon outline that follows the flow of the passage.

${format(p, '{"title": "...", "main_idea": "one sentence", "points": [{"heading": "...", "verses": "verse numbers", "explain": "two or three sentences", "apply": "one or two sentences"}], "closing": "two or three sentences"}')}`

/** Finds a JSON object in a reply that may also hold prose or code fences. */
export function extractJson(reply: string): Record<string, unknown> | null {
  const start = reply.indexOf('{')
  const end = reply.lastIndexOf('}')
  if (start < 0 || end <= start) return null
  const raw = reply.slice(start, end + 1)
  for (const candidate of [raw, escapeNewlines(raw)]) {
    try {
      const value: unknown = JSON.parse(candidate)
      if (value && typeof value === 'object' && !Array.isArray(value))
        return value as Record<string, unknown>
    } catch {
      // try the next form
    }
  }
  return null
}

/** Models sometimes put real line breaks inside JSON strings. */
function escapeNewlines(raw: string): string {
  let inString = false
  let out = ''
  for (let i = 0; i < raw.length; i++) {
    const c = raw[i]
    if (c === '\\') {
      out += c + (raw[++i] ?? '')
      continue
    }
    if (c === '"') inString = !inString
    out += inString && c === '\n' ? '\\n' : inString && (c === '\r' || c === '\t') ? ' ' : c
  }
  return out
}

const str = (v: unknown) => (typeof v === 'string' ? v.trim() : typeof v === 'number' ? String(v) : '')

/** A reply that was meant to be JSON but is broken; showing it raw would help nobody. */
function refuseBrokenJson(reply: string) {
  if (/\{\s*"\w+"\s*:/.test(reply)) throw new Error('BT Servant’s reply could not be read. Try again.')
}

function plain(reply: string): Pick<Finding, 'title' | 'meta' | 'body' | 'connection'> {
  const text = reply.replace(/```\w*/g, '').trim()
  const first = text.split('\n')[0].replace(/[#*_]/g, '').trim()
  const isTitle = first.length > 0 && first.length <= 90 && text.includes('\n')
  return {
    title: isTitle ? first : '',
    meta: '',
    body: (isTitle ? text.slice(text.indexOf('\n')) : text).replace(/\*\*/g, '').trim(),
    connection: '',
  }
}

export function parseStory(reply: string, kind: 'story' | 'missionary'): Finding {
  const id = crypto.randomUUID()
  const j = extractJson(reply)
  const body = str(j?.story)
  if (!body) {
    refuseBrokenJson(reply)
    return { id, kind, ...plain(reply) }
  }
  const meta =
    kind === 'story' ? str(j?.type) : [j?.who, j?.where, j?.when].map(str).filter(Boolean).join(' · ')
  return { id, kind, title: str(j?.title), meta, body, connection: str(j?.connection) }
}

export function parseThemes(reply: string): string[] {
  const themes = extractJson(reply)?.themes
  if (!Array.isArray(themes)) return []
  return themes.map(str).filter(Boolean)
}

/** Titles, links and dates always come from the headline list, never from the reply. */
export function parseNews(reply: string, headlines: Headline[]): Finding[] | null {
  const choices = extractJson(reply)?.choices
  if (!Array.isArray(choices)) return null
  const used = new Set<number>()
  const out: Finding[] = []
  for (const c of choices as Record<string, unknown>[]) {
    const n = Number(c?.number)
    const h = headlines[n - 1]
    if (!h || used.has(n)) continue
    used.add(n)
    out.push({
      id: crypto.randomUUID(),
      kind: 'news',
      title: h.title,
      meta: '',
      body: str(c.summary),
      connection: str(c.connection),
      link: { url: h.url, source: h.source, date: h.date },
    })
  }
  return out.slice(0, 3)
}

export function parseOutline(reply: string): { title: string; text: string } {
  const j = extractJson(reply)
  if (!Array.isArray(j?.points)) {
    refuseBrokenJson(reply)
    return { title: '', text: plain(reply).body }
  }
  const points = (j.points as Record<string, unknown>[]).map((p, i) =>
    [
      `${i + 1}. ${str(p.heading)}${str(p.verses) ? ` (${str(p.verses)})` : ''}`,
      str(p.explain),
      str(p.apply) && `→ ${str(p.apply)}`,
    ]
      .filter(Boolean)
      .join('\n'),
  )
  return { title: str(j.title), text: [str(j.main_idea), ...points, str(j.closing)].filter(Boolean).join('\n\n') }
}
