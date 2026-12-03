import { Baby, CheckCircle2, Ellipsis, IdCard, Keyboard, Landmark, Loader2, Mic, MicOff, Plane, Play, Send, Square, TriangleAlert } from 'lucide-react'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { api, ApiError, type Case, type FactCheck, type ServiceBrief, type Source, type ToolCall } from '../api'
import { blobToBase64, record, speak, stopSpeaking, type Recording } from '../audio'
import { CaseView } from '../components/CaseView'
import { FactCheckBadge, Notice, TopBar } from '../components/ui'
import { useLang, type Key } from '../i18n'

type Phase = 'idle' | 'listening' | 'thinking' | 'speaking'
type Entry = { role: 'user' | 'agent'; text: string; trace?: ToolCall[]; fact?: FactCheck; sources?: Source[] }
type Pending = { audio?: string; messages: Entry[] }

const TILES: { icon: typeof IdCard; ur: string; en: string }[] = [
  { icon: IdCard, ur: 'شناختی کارڈ کی تجدید', en: 'CNIC renewal' },
  { icon: Baby, ur: 'ب فارم', en: 'B-form' },
  { icon: Plane, ur: 'پاسپورٹ', en: 'Passport' },
  { icon: Landmark, ur: 'ڈومیسائل', en: 'Domicile' },
]

export default function Home() {
  const { t, lang } = useLang()
  const [entries, setEntries] = useState<Entry[]>([])
  const [phase, setPhase] = useState<Phase>('idle')
  const [caseValue, setCaseValue] = useState<Case | null>(null)
  const [error, setError] = useState<{ key: Key; retry?: Pending } | null>(null)
  const [mic, setMic] = useState<'ok' | 'denied' | 'unsupported'>(() => ('mediaDevices' in navigator ? 'ok' : 'unsupported'))
  const [typing, setTyping] = useState(false)
  const [moreOpen, setMoreOpen] = useState(false)
  const [services, setServices] = useState<ServiceBrief[]>([])
  const rec = useRef<Recording | null>(null)
  const bottom = useRef<HTMLDivElement>(null)
  const started = entries.length > 0

  useEffect(() => { bottom.current?.scrollIntoView({ behavior: 'smooth', block: 'end' }) }, [entries, phase])

  const greeting = (): Entry => ({ role: 'agent', text: t('greeting') })

  async function send(p: Pending) {
    setPhase('thinking')
    setError(null)
    try {
      const res = await api.ask({
        lang,
        messages: p.messages.map(({ role, text }) => ({ role, text })),
        audio_base64: p.audio,
      })
      const next: Entry[] = [...p.messages]
      if (res.transcript) next.push({ role: 'user', text: res.transcript })
      next.push({ role: 'agent', text: res.reply, trace: res.trace, fact: res.fact_check, sources: res.web_sources })
      setEntries(next)
      if (res.case) setCaseValue(res.case)
      setPhase('speaking')
      await speak(res.reply, lang)
      setPhase(ph => (ph === 'speaking' ? 'idle' : ph))
    } catch (e) {
      const code = e instanceof ApiError ? e.code : ''
      const key: Key = code === 'offline' ? 'offline' : code === 'ai_not_configured' ? 'aiOff' : code === 'rate_limited' ? 'rateLimited' : 'aiError'
      setError({ key, retry: p })
      setPhase('idle')
    }
  }

  const base = () => (entries.length ? entries : [greeting()])

  function sendText(text: string) {
    const messages = [...base(), { role: 'user' as const, text }]
    setEntries(messages)
    void send({ messages })
  }

  async function onSpeak() {
    if (phase === 'speaking') { stopSpeaking(); setPhase('idle'); return }
    if (phase === 'listening') { rec.current?.stop(); return }
    if (phase === 'thinking') return
    try {
      const r = await record()
      rec.current = r
      if (!entries.length) setEntries([greeting()])
      setPhase('listening')
      const wav = await r.done
      rec.current = null
      void send({ messages: base(), audio: await blobToBase64(wav) })
    } catch {
      setMic('denied')
      setPhase('idle')
    }
  }

  async function openMore() {
    setMoreOpen(o => !o)
    if (!services.length) setServices(await api.services().catch(() => []))
  }

  const statusKey: Key = { idle: 'speak', listening: 'listening', thinking: 'thinking', speaking: 'speaking' }[phase] as Key

  const speakButton = (size: 'lg' | 'md') => (
    <div className="flex flex-col items-center gap-2">
      <div className="relative grid place-items-center">
        {(phase === 'listening' || phase === 'speaking') && (
          <span aria-hidden className="absolute inset-0 rounded-full border-4 border-accent pulse-ring" />
        )}
        {phase === 'thinking' && <span aria-hidden className="absolute -inset-1 rounded-full border-4 border-primary-soft border-t-primary spin" />}
        <button
          type="button"
          onClick={onSpeak}
          disabled={mic !== 'ok'}
          aria-label={phase === 'speaking' || phase === 'listening' ? t('tapToStop') : t('speak')}
          className={`${size === 'lg' ? 'w-28 h-28' : 'w-20 h-20'} rounded-full bg-primary text-white grid place-items-center shadow-[var(--shadow-speak)]
            disabled:bg-muted disabled:shadow-none ${phase === 'listening' || phase === 'speaking' ? 'ring-4 ring-accent' : ''}`}
        >
          {mic !== 'ok' ? <MicOff className="w-10 h-10" aria-hidden />
            : phase === 'speaking' || phase === 'listening' ? <Square className="w-9 h-9" aria-hidden />
            : <Mic className={size === 'lg' ? 'w-12 h-12' : 'w-9 h-9'} aria-hidden />}
        </button>
      </div>
      <p className="t-lg font-bold" aria-live="polite">{t(statusKey)}</p>
      {(phase === 'speaking' || phase === 'listening') && <p className="t-sm text-muted">{t('tapToStop')}</p>}
    </div>
  )

  const tiles = (
    <div className="flex flex-col gap-2 w-full">
      <h2 className="t-lg font-bold">{t('pickTask')}</h2>
      <div className="grid grid-cols-2 gap-2">
        {TILES.map(({ icon: Icon, ur, en }) => (
          <button key={en} type="button" onClick={() => sendText(lang === 'ur' ? ur : en)} disabled={phase === 'thinking'}
            className="min-h-14 p-3 rounded-[var(--radius-md)] bg-surface border border-line shadow-[var(--shadow-card)] hover:border-primary text-start flex items-center gap-2 t-lg">
            <Icon className="w-6 h-6 text-primary shrink-0" aria-hidden />{lang === 'ur' ? ur : en}
          </button>
        ))}
        <button type="button" onClick={openMore} aria-expanded={moreOpen}
          className="min-h-14 p-3 rounded-[var(--radius-md)] bg-surface border border-line text-start flex items-center gap-2 t-lg col-span-2">
          <Ellipsis className="w-6 h-6 text-primary" aria-hidden />{t('more')}
        </button>
      </div>
      {moreOpen && (
        <ul className="grid gap-2 sm:grid-cols-2">
          {services.map(s => (
            <li key={s.id}>
              <button type="button" onClick={() => sendText(lang === 'ur' ? s.name_ur : s.name_en)}
                className="w-full min-h-12 px-3 rounded-[var(--radius-sm)] bg-primary-soft text-primary text-start t-base font-bold">
                {lang === 'ur' ? s.name_ur : s.name_en}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )

  const textForm = <TextForm disabled={phase === 'thinking'} onSend={sendText} />

  const errorBox = error && (
    <Notice tone={error.key === 'aiOff' ? 'warn' : 'danger'}
      action={error.retry && error.key !== 'aiOff' && (
        <button type="button" onClick={() => send(error.retry!)} className="min-h-11 px-4 rounded-full bg-surface border border-line t-base font-bold">{t('tryAgain')}</button>
      )}>
      {t(error.key)}
    </Notice>
  )

  const micNotice = mic !== 'ok' && <Notice tone="warn">{t('micDenied')}</Notice>

  if (!started) {
    return (
      <div className="min-h-dvh flex flex-col">
        <TopBar />
        <main className="flex-1 w-full max-w-[1200px] mx-auto px-4 lg:px-8 pb-8 grid lg:grid-cols-2 gap-8 items-center">
          <div className="flex flex-col items-center lg:items-start gap-4 text-center lg:text-start">
            <h1 className="t-3xl font-bold">{t('headline')}</h1>
            <p className="t-lg text-success font-bold inline-flex items-center gap-2"><CheckCircle2 className="w-5 h-5" aria-hidden />{t('free')}</p>
            <div className="py-4 lg:self-center">{speakButton('lg')}</div>
            <p className="t-base text-muted lg:self-center">{t('hint')}</p>
            {micNotice}
            {errorBox}
            {typing ? textForm : (
              <button type="button" onClick={() => setTyping(true)} className="min-h-11 px-4 inline-flex items-center gap-2 text-primary underline underline-offset-4 t-base lg:self-center">
                <Keyboard className="w-5 h-5" aria-hidden />{t('typeInstead')}
              </button>
            )}
          </div>
          <div className="flex flex-col gap-4">
            {tiles}
            <p className="t-sm text-muted">{t('footer')}{' '}<a href="/sources" className="text-primary underline underline-offset-4">{t('officialSites')}</a></p>
          </div>
        </main>
      </div>
    )
  }

  return (
    <div className="min-h-dvh flex flex-col">
      <TopBar back="/" />
      <main className={`flex-1 w-full max-w-[1200px] mx-auto px-4 lg:px-8 grid gap-6 ${caseValue ? 'lg:grid-cols-2' : 'max-w-[720px]'}`}>
        <section className="flex flex-col gap-3 pb-64 lg:pb-8" aria-label={t('speak')}>
          {entries.map((e, i) => <Bubble key={i} entry={e} />)}
          {phase === 'thinking' && (
            <div className="self-start inline-flex items-center gap-2 t-base text-muted"><Loader2 className="w-5 h-5 spin" aria-hidden />{t('thinking')}</div>
          )}
          {errorBox}
          {micNotice}
          {mic !== 'ok' && tiles}
          <div ref={bottom} />
        </section>
        {caseValue && (
          <aside className="hidden lg:block pb-8">
            <div className="sticky top-4 bg-bg">
              <CaseView value={caseValue} onChange={setCaseValue} compact />
              <a href={`/case/${caseValue.token}`} className="mt-4 inline-flex min-h-11 items-center px-4 rounded-full bg-primary text-white t-base font-bold">{t('open')} · {t('yourChecklist')}</a>
            </div>
          </aside>
        )}
      </main>
      <div className={`fixed bottom-0 inset-x-0 bg-gradient-to-t from-bg via-bg to-transparent pt-6 pb-4 px-4 ${caseValue ? 'lg:end-auto lg:w-1/2' : ''}`}>
        <div className="max-w-[720px] mx-auto flex flex-col gap-2">
          {caseValue && (
            <a href={`/case/${caseValue.token}`} className="lg:hidden fade-up rounded-[var(--radius-md)] bg-primary text-white px-4 min-h-14 flex items-center justify-between t-lg font-bold">
              <span>{t('checklistReady')}</span><span>{t('open')}</span>
            </a>
          )}
          <div className="flex items-end justify-center gap-4">
            {speakButton('md')}
            <button type="button" onClick={() => setTyping(v => !v)} aria-label={t('typeInstead')} aria-pressed={typing}
              className="min-h-12 min-w-12 rounded-full border border-line bg-surface grid place-items-center mb-12">
              <Keyboard className="w-6 h-6" aria-hidden />
            </button>
          </div>
          {typing && textForm}
        </div>
      </div>
    </div>
  )
}

function TextForm({ onSend, disabled }: { onSend: (text: string) => void; disabled: boolean }) {
  const { t } = useLang()
  const [text, setText] = useState('')
  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (!text.trim()) return
    onSend(text.trim())
    setText('')
  }
  return (
    <form onSubmit={submit} className="flex gap-2 w-full">
      <label className="sr-only" htmlFor="ask-text">{t('typePlaceholder')}</label>
      <input id="ask-text" value={text} onChange={e => setText(e.target.value)} placeholder={t('typePlaceholder')} autoFocus
        className="flex-1 min-h-12 px-4 rounded-full border border-line bg-surface t-base" />
      <button type="submit" disabled={disabled || !text.trim()} aria-label={t('send')}
        className="min-h-12 min-w-12 rounded-full bg-primary text-white grid place-items-center disabled:bg-muted">
        <Send className="w-5 h-5 rtl:-scale-x-100" aria-hidden />
      </button>
    </form>
  )
}

function Bubble({ entry }: { entry: Entry }) {
  const { lang, t } = useLang()
  if (entry.role === 'user') {
    return <p className="fade-up self-end max-w-[85%] rounded-[var(--radius-md)] bg-surface border border-line px-4 py-2 t-base"><bdi>{entry.text}</bdi></p>
  }
  return (
    <div className="fade-up self-start max-w-[92%] flex flex-col gap-2">
      {entry.trace?.map((c, i) => (
        <p key={i} className="fade-up inline-flex items-center gap-2 t-sm rounded-[var(--radius-sm)] border border-line bg-surface px-3 self-start" style={{ animationDelay: `${i * 120}ms` }}>
          {c.ok ? <CheckCircle2 className="w-4 h-4 text-success" aria-hidden /> : <TriangleAlert className="w-4 h-4 text-warn" aria-hidden />}
          {lang === 'ur' ? c.label_ur : c.label_en}
        </p>
      ))}
      <div className="rounded-[var(--radius-md)] bg-primary-soft px-4 py-2 t-base flex items-start gap-2">
        <p className="flex-1"><bdi>{entry.text}</bdi></p>
        <button type="button" onClick={() => speak(entry.text, lang)} aria-label={t('listen')} className="min-h-11 min-w-11 grid place-items-center rounded-full hover:bg-surface text-primary">
          <Play className="w-5 h-5 rtl:-scale-x-100" aria-hidden />
        </button>
      </div>
      {entry.fact && <FactCheckBadge fact={entry.fact} />}
      {!!entry.sources?.length && (
        <p className="t-sm text-muted flex flex-wrap gap-x-3">
          {entry.sources.map(s => (
            <a key={s.url} href={s.url} target="_blank" rel="noreferrer" className="latin text-primary underline underline-offset-4 inline-flex items-center min-h-11">{s.title}</a>
          ))}
        </p>
      )}
    </div>
  )
}
