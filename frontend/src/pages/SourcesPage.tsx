import { ExternalLink } from 'lucide-react'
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
        <h1 className="t-2xl font-bold">{t('officialSites')} {sites && <span className="num text-muted">({sites.length})</span>}</h1>
        <p className="t-base text-muted">{t('officialSitesLead')}</p>
        <label className="flex flex-col gap-1 max-w-md">
          <span className="t-sm font-bold">{t('search')}</span>
          <input value={q} onChange={e => setQ(e.target.value)} className="min-h-12 px-4 rounded-full border border-line bg-surface t-base latin" dir="ltr" />
        </label>
        {failed && <Notice tone="danger">{t('offline')}</Notice>}
        {groups.map(([cat, list]) => (
          <section key={cat} className="flex flex-col gap-2" dir="ltr" lang="en">
            <h2 className="t-xl font-bold">{cat}</h2>
            <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {list.map(s => (
                <li key={s.url}>
                  <a href={s.url} target="_blank" rel="noreferrer" className="block min-h-14 rounded-[var(--radius-md)] border border-line bg-surface px-3 py-2 hover:border-primary">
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
