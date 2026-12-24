// USFM -> plain verses. Plain JS so the Node build script and the tests share it.

/** Markers whose line content is not Scripture text (ids, intros, headings, remarks). */
const SKIP_LINE =
  /^(id|usfm|ide|sts|rem|h\d?|toca?\d|mte?\d?|i[a-z]*\d?|s\d?|sr|ms\d?|mr|r|sd\d?|sp|d|qa|cl|cp|cd|ca|va|vp|lit|ts|k\d?|periph)$/

function stripInline(text) {
  return (
    text
      // notes and cross-references, content and all
      .replace(/\\(f|fe|ef|x|ex)\s[\s\S]*?\\\1\*/g, '')
      // IRV Hindi sets its cross-references as bracketed bold-italic text
      .replace(/\s*\\bdit\s+[([][^\\]*\\bdit\*/g, '')
      // figures and alternate / published numbers
      .replace(/\\(fig|ca|va|vp|rq|pro)\s[\s\S]*?\\\1\*/g, '')
      // milestones, e.g. \zaln-s |x-strong="..."\*  \zaln-e\*  \ts\*
      .replace(/\\[a-z0-9]+(?:-[se])?(?:\s*\|[^\\]*)?\\\*/g, '')
      // \w word|attributes\w*
      .replace(/\\(\+?)(w|rb|jmp)\s+([^\\|]*)(?:\|[^\\]*)?\\\1\2\*/g, '$3')
  )
}

function clean(text) {
  return text
    .replace(/\\\+?[a-z]+\d*\*/g, '') // closing character styles
    .replace(/\\\+?[a-z]+\d*(\s|$)/g, '') // opening character styles
    // the same references where the source left the marker out; never part of a verse
    .replace(/\s*\([^()]*\d+:\d+[^()]*\)/g, '')
    .replace(/\/\//g, ' ')
    .replace(/~/g, '\u00a0')
    .replace(/[ \t\r\n]+/g, ' ')
    .replace(/ +([,.;:!?”’)\]।])/g, '$1')
    .trim()
}

/**
 * @param {string} source USFM text of one book
 * @returns {{ id: string, name: string, chapters: [number, number, string][][] }}
 *   chapters[c-1] is a list of [firstVerse, lastVerse, text]
 */
export function parseUsfm(source) {
  const text = stripInline(source.replace(/^\ufeff/, '').replace(/\r\n?/g, '\n'))
  const id = (/^\\id\s+(\w{3})/m.exec(text)?.[1] ?? '').toUpperCase()
  const name =
    /^\\h\s+(.+)$/m.exec(text)?.[1].trim() || /^\\toc2\s+(.+)$/m.exec(text)?.[1].trim() || id

  const chapters = []
  let chapter = null
  let verse = null

  // Break before every paragraph-level marker, \c and \v, wherever it occurs.
  const lines = text.replace(/\\(c|v)\s/g, '\n\\$1 ').split('\n')
  for (const line of lines) {
    const m = /^\s*\\([a-z]+\d*)(?:\s+|$)(.*)$/.exec(line)
    if (m?.[1] === 'c') {
      chapter = []
      chapters[parseInt(m[2], 10) - 1] = chapter
      verse = null
      continue
    }
    if (m?.[1] === 'v') {
      const v = /^(\d+)[a-z]?(?:\s*[-,\u2013]\s*(\d+)[a-z]?)?\s*(.*)$/.exec(m[2])
      if (!v || !chapter) continue
      const start = Number(v[1])
      verse = [start, v[2] ? Number(v[2]) : start, v[3]]
      chapter.push(verse)
      continue
    }
    if (m && SKIP_LINE.test(m[1])) continue
    if (verse) verse[2] += ' ' + (m ? m[2] : line)
  }

  for (let c = 0; c < chapters.length; c++) {
    const list = (chapters[c] ??= [])
    list.forEach((v, i) => {
      v[2] = clean(v[2])
      // A bridge can never run past the next verse that is really there.
      const next = list[i + 1]
      if (next && next[0] > v[0] && v[1] >= next[0]) v[1] = next[0] - 1
    })
  }
  return { id, name, chapters }
}
