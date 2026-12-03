import { useEffect, useState } from 'react'
import { api, ApiError, type Case } from '../api'
import { CaseView } from '../components/CaseView'
import { Notice, TopBar } from '../components/ui'
import { useLang } from '../i18n'

export default function CasePage({ token }: { token: string }) {
  const { t } = useLang()
  const [value, setValue] = useState<Case | null>(null)
  const [error, setError] = useState<'notFound' | 'offline' | null>(null)

  useEffect(() => {
    api.getCase(token).then(setValue).catch(e => setError(e instanceof ApiError && e.code === 'case_not_found' ? 'notFound' : 'offline'))
  }, [token])

  return (
    <div className="min-h-dvh">
      <TopBar back="/" />
      <main className="max-w-[640px] mx-auto px-4 pb-12">
        {error === 'notFound' && (
          <div className="flex flex-col gap-3 items-start">
            <Notice tone="warn">{t('caseNotFound')}</Notice>
            <a href="/" className="min-h-11 inline-flex items-center px-4 rounded-full bg-primary text-white t-base font-bold">{t('startAgain')}</a>
          </div>
        )}
        {error === 'offline' && (
          <Notice tone="danger" action={<button type="button" onClick={() => location.reload()} className="min-h-11 px-4 rounded-full bg-surface border border-line t-base font-bold">{t('tryAgain')}</button>}>
            {t('offline')}
          </Notice>
        )}
        {!value && !error && (
          <div className="flex flex-col gap-3" aria-busy="true">
            {[0, 1, 2, 3].map(i => <div key={i} className="h-24 rounded-[var(--radius-md)] bg-sunk animate-pulse" />)}
          </div>
        )}
        {value && <CaseView value={value} onChange={setValue} />}
      </main>
    </div>
  )
}
