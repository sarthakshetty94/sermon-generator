import type { Finding, LangCode } from '../lib/types'

export const formatDate = (iso: string) =>
  iso ? new Date(iso + 'T00:00:00').toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }) : ''

export function FindingView({ finding: f, lang }: { finding: Finding; lang: LangCode }) {
  return (
    <div>
      {f.title && <h3 className="font-serif text-xl leading-snug font-semibold" lang={f.kind === 'news' ? 'en' : lang}>{f.title}</h3>}
      {f.meta && <p className="mt-1 text-sm text-soft" lang={lang}>{f.meta}</p>}
      {f.link && (
        <p className="mt-1 text-sm">
          <a className="underline underline-offset-2" href={f.link.url} target="_blank" rel="noreferrer">Read at {f.link.source}</a>
          {f.link.date && <span className="text-soft"> · {formatDate(f.link.date)}</span>}
        </p>
      )}
      <div lang={lang}>
        {f.body && <p className="scripture mt-3 font-serif text-[1.05rem] whitespace-pre-line">{f.body}</p>}
        {f.connection && <p className="mt-3 rounded-xl bg-glow px-4 py-3 leading-relaxed">{f.connection}</p>}
      </div>
    </div>
  )
}
