// Builds public/bibles/** from the local IRV folders and the pinned Door43 ULT release.
// The source folders are only ever read.
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { unzipSync } from 'fflate'
import { parseUsfm } from '../src/lib/usfm.js'

const SOURCE = process.env.IRV_SOURCE_DIR ?? 'D:\\Claude Lab'
const OUT = join(import.meta.dirname, '..', 'public', 'bibles')
const ULT_TAG = 'v93'
const ULT_ZIP = `https://git.door43.org/unfoldingWord/en_ult/archive/${ULT_TAG}.zip`

const CANON =
  'GEN EXO LEV NUM DEU JOS JDG RUT 1SA 2SA 1KI 2KI 1CH 2CH EZR NEH EST JOB PSA PRO ECC SNG ISA JER LAM EZK DAN HOS JOL AMO OBA JON MIC NAM HAB ZEP HAG ZEC MAL MAT MRK LUK JHN ACT ROM 1CO 2CO GAL EPH PHP COL 1TH 2TH 1TI 2TI TIT PHM HEB JAS 1PE 2PE 1JN 2JN 3JN JUD REV'.split(' ')

const CC = 'CC BY-SA 4.0'
const BIBLES = [
  { id: 'ult', short: 'ULT', name: 'unfoldingWord® Literal Text', lang: 'en', langName: 'English', license: CC, version: ULT_TAG },
  { id: 'irv-ta', short: 'IRV தமிழ்', name: 'Indian Revised Version – Tamil', lang: 'ta', langName: 'தமிழ்', license: CC, dir: 'IRV Tamil', pattern: /^\d{2}(\w{3})IRVTam\.SFM$/i },
  { id: 'irv-ml', short: 'IRV മലയാളം', name: 'Indian Revised Version – Malayalam', lang: 'ml', langName: 'മലയാളം', license: CC, dir: 'IRV Malayalam', pattern: /^\d{2}(\w{3})IRVMal\.SFM$/i },
  { id: 'irv-hi', short: 'IRV हिन्दी', name: 'Indian Revised Version – Hindi', lang: 'hi', langName: 'हिन्दी', license: CC, dir: 'IRV Hindi', pattern: /^\d{2}-(\w{3})\.usfm$/i },
]

function localBooks({ dir, pattern }) {
  const folder = join(SOURCE, dir)
  if (!existsSync(folder)) throw new Error(`Missing IRV folder: ${folder} (set IRV_SOURCE_DIR)`)
  return readdirSync(folder).filter((f) => pattern.test(f)).map((f) => readFileSync(join(folder, f), 'utf8'))
}

async function ultBooks() {
  const res = await fetch(ULT_ZIP)
  if (!res.ok) throw new Error(`ULT download failed: ${res.status}`)
  const files = unzipSync(new Uint8Array(await res.arrayBuffer()), { filter: (f) => /\/\d{2}-\w{3}\.usfm$/.test(f.name) })
  return Object.values(files).map((b) => new TextDecoder().decode(b))
}

let problems = 0
const index = []
for (const bible of BIBLES) {
  const sources = bible.dir ? localBooks(bible) : await ultBooks()
  const outDir = join(OUT, bible.id)
  rmSync(outDir, { recursive: true, force: true })
  mkdirSync(outDir, { recursive: true })
  const books = []
  let verses = 0
  let markers = 0
  const report = []
  for (const source of sources) {
    const book = parseUsfm(source)
    const found = book.chapters.flat()
    if (!CANON.includes(book.id) || found.length === 0) {
      report.push(`skipped ${book.id || '?'} (${found.length} verses)`)
      continue
    }
    markers += (source.match(/\\v\s+\d/g) ?? []).length
    verses += found.length
    book.chapters.forEach((list, c) => {
      let previous = 0
      if (list.length === 0) report.push(`${book.id} ${c + 1}: no verses`)
      for (const [first, last, text] of list) {
        const ref = `${book.id} ${c + 1}:${first}`
        if (!text) report.push(`${ref}: empty`)
        if (/[\\|]/.test(text)) report.push(`${ref}: leftover markup: ${text.slice(0, 80)}`)
        if (first !== previous + 1) report.push(`${ref}: follows verse ${previous}`)
        previous = last
      }
    })
    writeFileSync(join(outDir, `${book.id}.json`), JSON.stringify({ chapters: book.chapters }))
    books.push({ id: book.id, name: book.name, chapters: book.chapters.length })
  }
  books.sort((a, b) => CANON.indexOf(a.id) - CANON.indexOf(b.id))
  const { dir: _dir, pattern: _pattern, ...meta } = bible
  index.push({ ...meta, books })
  if (markers !== verses) problems++
  console.log(`${bible.id}: ${books.length} books, ${verses} verses (source markers ${markers})`)
  report.forEach((r) => console.log('   ' + r))
}
writeFileSync(join(OUT, 'index.json'), JSON.stringify(index))
if (problems) {
  console.error('Verse counts do not match the sources.')
  process.exitCode = 1
}
