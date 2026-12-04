import { ExternalLink, Globe, Search } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { api } from '../api'
import { Notice, TopBar } from '../components/ui'
import { useLang } from '../i18n'

type Site = { name: string; domain: string; url: string; category: string }

/** The official websites Humsaya's knowledge comes from (AskPakistan's public directory). */
export default function SourcesPage() {
  const { t } = useLang()
  const [sites, setSites] = useState<Site[] | null>(null)
  const [failed, setFailed] = useState(false)
  const [q, setQ] = useState('')

  useEffect(() => { api.sources().then(d => setSites(d.sites)).catch(() => setFailed(true)) }, [])

  const groups = useMemo(() => {
    const needle = q.trim().toLowerCase()
    const map = new Map<string, Site[]>()
    for (const s of sites ?? []) {
      if (needle && !`${s.name} ${s.domain}`.toLowerCase().includes(needle)) continue
      map.set(s.category, [...(map.get(s.category) ?? []), s])
    }
    return [...map]
  }, [sites, q])

  return (
    <div className="min-h-dvh">
      <TopBar back="/" />
      <main className="max-w-[1200px] mx-auto px-4 lg:px-8 pb-12 flex flex-col gap-4">
        <section className="on-night relative overflow-hidden rounded-[var(--radius-lg)] bg-night p-5 lg:p-8 flex flex-col gap-3">
          <div aria-hidden className="absolute inset-0 jaali jaali-fade" />
          <div className="relative flex items-center gap-3">
            <span className="w-12 h-12 rounded-full bg-accent-bright text-ink grid place-items-center shrink-0"><Globe className="w-6 h-6" aria-hidden /></span>
            <h1 className="t-2xl font-bold">{t('officialSites')} {sites && <span className="num text-accent-bright">{sites.length}</span>}</h1>
          </div>
          <p className="relative t-base text-on-night-muted max-w-[60ch]">{t('officialSitesLead')}</p>
          <label className="relative flex items-center gap-2 max-w-md min-h-12 px-4 rounded-full bg-bg text-ink focus-within:outline focus-within:outline-3 focus-within:outline-accent-bright">
            <Search className="w-5 h-5 text-muted shrink-0" aria-hidden />
            <span className="sr-only">{t('search')}</span>
            <input value={q} onChange={e => setQ(e.target.value)} placeholder={t('search')} className="flex-1 min-w-0 bg-transparent t-base latin outline-none placeholder:text-muted" dir="ltr" />
          </label>
        </section>
        {failed && <Notice tone="danger">{t('offline')}</Notice>}
        {groups.map(([cat, list]) => (
          <section key={cat} className="flex flex-col gap-2" dir="ltr" lang="en">
            <h2 className="eyebrow text-primary pt-2">{cat} <span className="num text-muted">· {list.length}</span></h2>
            <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {list.map(s => (
                <li key={s.url}>
                  <a href={s.url} target="_blank" rel="noreferrer" className="block min-h-14 rounded-[var(--radius-md)] border border-line bg-surface px-3 py-2 hover:border-primary hover:bg-primary-soft transition-colors duration-150">
                    <span className="block t-base font-bold">{s.name}</span>
                    <span className="t-sm text-muted inline-flex items-center gap-1"><ExternalLink className="w-3 h-3" aria-hidden />{s.domain}</span>
                  </a>
                </li>
              ))}
            </ul>
          </section>
        ))}
        <p className="t-sm text-muted">{t('directoryCredit')}</p>
      </main>
    </div>
  )
}
