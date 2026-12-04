import { AlertTriangle, ArrowLeft, CheckCircle2, Circle, ExternalLink, Languages, Loader2, ShieldCheck, XCircle } from 'lucide-react'
import { Avatar, type Mood } from './Avatar'
import { useEffect, useState, type ReactNode } from 'react'
import type { FactCheck, Source, Status } from '../api'
import { formatDate, useLang, type Key } from '../i18n'

export function TopBar({ back, mood = 'idle' }: { back?: string; mood?: Mood }) {
  const { t, lang, setLang } = useLang()
  return (
    <header className="sticky top-0 z-20 bg-bg/90 backdrop-blur-md border-b border-line/70 mb-4">
      <div className="w-full flex items-center justify-between gap-2 px-4 lg:px-8 py-2 max-w-[1200px] mx-auto">
        <div className="flex items-center gap-2">
          {back && (
            <a href={back} className="min-h-11 min-w-11 grid place-items-center rounded-full hover:bg-sunk" aria-label={t('back')}>
              <ArrowLeft className="w-6 h-6 rtl:rotate-180" aria-hidden />
            </a>
          )}
          <a href="/" className="flex items-center gap-2 font-bold text-primary min-h-11">
            <Avatar mood={mood} size={40} className={mood === 'idle' ? 'avatar-still' : ''} />
            <span className="t-xl" lang="ur">ہمسایہ</span>
            <span className="t-base latin text-muted hidden sm:inline">Humsaya</span>
          </a>
        </div>
        <button
          type="button"
          onClick={() => setLang(lang === 'ur' ? 'en' : 'ur')}
          className="min-h-11 px-4 rounded-full border border-line bg-surface t-base font-bold inline-flex items-center gap-2 hover:border-primary"
          lang={lang === 'ur' ? 'en' : 'ur'}
        >
          <Languages className="w-5 h-5 text-primary" aria-hidden />
          {t('language')}
        </button>
      </div>
    </header>
  )
}

const STATUS: Record<Status, { key: Key; cls: string; Icon: typeof Circle }> = {
  unchecked: { key: 'notChecked', cls: 'bg-sunk text-muted', Icon: Circle },
  have: { key: 'haveIt', cls: 'bg-success-soft text-success', Icon: CheckCircle2 },
  expired_ok: { key: 'haveIt', cls: 'bg-success-soft text-success', Icon: CheckCircle2 },
  missing: { key: 'missing', cls: 'bg-danger-soft text-danger', Icon: XCircle },
  wrong_type: { key: 'wrongType', cls: 'bg-danger-soft text-danger', Icon: XCircle },
  expired: { key: 'expired', cls: 'bg-warn-soft text-warn', Icon: AlertTriangle },
  unclear: { key: 'unclear', cls: 'bg-warn-soft text-warn', Icon: AlertTriangle },
}

/** Status is never colour alone: icon + word. */
export function StatusBadge({ status, checking }: { status: Status; checking?: boolean }) {
  const { t } = useLang()
  if (checking) {
    return <Badge cls="bg-primary-soft text-primary" icon={<Loader2 className="w-4 h-4 spin" aria-hidden />}>{t('checking')}</Badge>
  }
  const { key, cls, Icon } = STATUS[status]
  return <Badge cls={cls} icon={<Icon className="w-4 h-4" aria-hidden />}>{t(key)}</Badge>
}

export function Badge({ cls, icon, children }: { cls: string; icon: ReactNode; children: ReactNode }) {
  return (
    <span className={`pill inline-flex items-center gap-1 rounded-[var(--radius-sm)] px-2 t-sm font-bold whitespace-nowrap ${cls}`}>
      {icon}
      {children}
    </span>
  )
}

export function FactCheckBadge({ fact, lastVerified }: { fact: FactCheck; lastVerified?: string | null }) {
  const { t, lang } = useLang()
  if (fact.status === 'checking') {
    return <Badge cls="bg-primary-soft text-primary" icon={<Loader2 className="w-4 h-4 spin" aria-hidden />}>{t('factChecking')}</Badge>
  }
  if (fact.status === 'verified') {
    return (
      <span className="inline-flex flex-wrap items-center gap-x-2">
        <Badge cls="bg-success-soft text-success" icon={<ShieldCheck className="w-4 h-4" aria-hidden />}>{t('factChecked')}</Badge>
        {lastVerified && <span className="t-sm text-muted">{t('lastChecked')}: <span className="num">{formatDate(lastVerified, lang)}</span></span>}
      </span>
    )
  }
  if (fact.status === 'none') return null
  return <Badge cls="bg-warn-soft text-warn" icon={<AlertTriangle className="w-4 h-4" aria-hidden />}>{t('confirmOffice')}</Badge>
}

export function SourceLine({ sources, lastVerified }: { sources: Source[]; lastVerified: string | null }) {
  const { t, lang } = useLang()
  return (
    <div className="t-sm text-muted flex flex-wrap items-center gap-x-3">
      {sources.filter((s, i) => sources.findIndex(o => new URL(o.url).host === new URL(s.url).host) === i).map(s => (
        <a key={s.url} href={s.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-primary underline underline-offset-4 latin min-h-11 sm:min-h-0" title={s.title}>
          <ExternalLink className="w-4 h-4" aria-hidden />
          {new URL(s.url).hostname.replace(/^www\./, '')}
        </a>
      ))}
      {lastVerified
        ? <span>{t('lastChecked')}: <span className="num">{formatDate(lastVerified, lang)}</span></span>
        : <span className="text-warn">{t('unverifiedService')}</span>}
    </div>
  )
}

export function Card({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <section className={`${className.includes('bg-') ? '' : 'bg-surface border border-line'} rounded-[var(--radius-md)] shadow-[var(--shadow-card)] p-4 ${className}`}>{children}</section>
}

export function Notice({ tone, children, action }: { tone: 'warn' | 'danger' | 'success'; children: ReactNode; action?: ReactNode }) {
  const cls = { warn: 'bg-warn-soft text-warn', danger: 'bg-danger-soft text-danger', success: 'bg-success-soft text-success' }[tone]
  return (
    <div role={tone === 'danger' ? 'alert' : 'status'} className={`rounded-[var(--radius-md)] p-3 t-base flex flex-wrap items-center justify-between gap-2 ${cls}`}>
      <span>{children}</span>
      {action}
    </div>
  )
}


/** A banner while the phone has no internet, so a failed answer isn't a mystery. */
export function OfflineBanner() {
  const { t } = useLang()
  const [offline, setOffline] = useState(!navigator.onLine)
  useEffect(() => {
    const on = () => setOffline(false), off = () => setOffline(true)
    addEventListener('online', on); addEventListener('offline', off)
    return () => { removeEventListener('online', on); removeEventListener('offline', off) }
  }, [])
  if (!offline) return null
  return <p role="status" className="sticky top-0 z-30 bg-danger text-white text-center t-sm font-bold px-4 py-2">{t('offlineBanner')}</p>
}

