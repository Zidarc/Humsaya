import {
  ArrowLeft, Baby, Banknote, Camera, CheckCircle2, ChevronDown, Ellipsis, Globe, IdCard, Keyboard, Landmark, ListChecks,
  MapPin, Mic, MicOff, Plane, Play, Search, Send, ShieldCheck, Square, TriangleAlert, XCircle,
} from 'lucide-react'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { api, ApiError, type Case, type Details, type FactCheck, type ServiceBrief, type Source, type Status, type ToolCall } from '../api'
import { blobToBase64, listen, speak, stopSpeaking, type Listening } from '../audio'
import { Avatar, type Mood } from '../components/Avatar'
import { CaseView, shrink } from '../components/CaseView'
import { Smudge } from '../components/Smudge'
import { FactCheckBadge, Notice, SourceLine, TopBar } from '../components/ui'
import { formatDate, formatRs, scriptLang, useLang, type Key } from '../i18n'

type Phase = 'idle' | 'listening' | 'thinking' | 'speaking'
type Entry = { role: 'user' | 'agent'; text: string; image?: string; trace?: ToolCall[]; fact?: FactCheck; sources?: Source[]; details?: Details }

const DOC_NAME: Record<string, [string, string]> = {
  cnic: ['شناختی کارڈ', 'a CNIC'], crc: ['ب فارم', 'a B-form'], birth_certificate: ['پیدائش کا سرٹیفکیٹ', 'a birth certificate'],
  passport: ['پاسپورٹ', 'a passport'], fee_receipt: ['فیس کی رسید', 'a fee receipt'], utility_bill: ['بجلی یا گیس کا بل', 'a utility bill'],
  certificate: ['سرٹیفکیٹ', 'a certificate'], photo: ['تصویر', 'a photo'], other: ['کوئی کاغذ', 'a document'],
}
/** Server error code -> what we tell the user. Anything unknown is "try again". */
const ERROR_KEYS: Record<string, Key> = {
  offline: 'offline', ai_not_configured: 'aiOff', rate_limited: 'rateLimited', image_too_big: 'imageTooBig',
  not_an_image: 'notImage', audio_too_long: 'didntCatch', bad_audio: 'didntCatch',
}
const errorKey = (code: string): Key => ERROR_KEYS[code] ?? 'aiError'

const RESULT: Partial<Record<Status, Key>> = { have: 'resHave', expired_ok: 'resExpiredOk', expired: 'resExpired', wrong_type: 'resWrong' }
type Pending = { audio?: string; messages: Entry[] }

const TILES: { icon: typeof IdCard; ur: string; en: string }[] = [
  { icon: IdCard, ur: 'شناختی کارڈ کی تجدید', en: 'CNIC renewal' },
  { icon: Baby, ur: 'ب فارم', en: 'B-form' },
  { icon: Plane, ur: 'پاسپورٹ', en: 'Passport' },
  { icon: Landmark, ur: 'ڈومیسائل', en: 'Domicile' },
]

const TOOL_ICON: Record<string, typeof Search> = {
  lookup_service: Search, calc_fee: Banknote, find_nearest_office: MapPin, make_checklist: ListChecks, search_official_sites: Globe,
}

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
  const [live, setLive] = useState('') // words heard so far while listening
  const [voicePending, setVoicePending] = useState(false) // audio sent, transcript not back yet
  const rec = useRef<Listening | null>(null)
  const cancelled = useRef(false)
  const [secs, setSecs] = useState(0) // listening timer
  const started = entries.length > 0

  // Scroll to the very end (past the dock), so the newest message sits right above it
  useEffect(() => { if (entries.length) window.scrollTo({ top: document.documentElement.scrollHeight, behavior: 'smooth' }) }, [entries, phase, live])

  useEffect(() => {
    if (phase !== 'listening') return
    setSecs(0)
    const id = setInterval(() => setSecs(s => s + 1), 1000)
    return () => clearInterval(id)
  }, [phase])

  const greeting = (): Entry => ({ role: 'agent', text: t('greeting') })

  async function send(p: Pending) {
    setPhase('thinking')
    setError(null)
    setVoicePending(!!p.audio)
    try {
      const res = await api.ask({
        lang,
        messages: p.messages.map(({ role, text }) => ({ role, text })),
        audio_base64: p.audio,
      })
      const next: Entry[] = [...p.messages]
      if (res.transcript) next.push({ role: 'user', text: res.transcript })
      next.push({ role: 'agent', text: res.reply, trace: res.trace, fact: res.fact_check, sources: res.web_sources, details: res.details })
      setEntries(next)
      if (res.case) setCaseValue(res.case)
      setPhase('speaking')
      await speak(res.reply, lang)
      setPhase(ph => (ph === 'speaking' ? 'idle' : ph))
    } catch (e) {
      const code = e instanceof ApiError ? e.code : ''
      const key = errorKey(code)
      setError({ key, retry: p })
      setPhase('idle')
    } finally {
      setVoicePending(false)
    }
  }

  const base = () => (entries.length ? entries : [greeting()])

  function sendText(text: string) {
    const messages = [...base(), { role: 'user' as const, text }]
    setEntries(messages)
    void send({ messages })
  }

  // Tap the mic to talk (also while Hamna is talking: she stops and listens). The listening bar has Cancel and Send.
  async function onSpeak() {
    if (phase === 'listening' || phase === 'thinking') return
    if (phase === 'speaking') stopSpeaking()
    setError(null)
    cancelled.current = false
    try {
      const l = await listen(lang, setLive)
      rec.current = l
      if (!entries.length) setEntries([greeting()])
      setPhase('listening')
      const heard = await l.done
      rec.current = null
      setLive('')
      if (cancelled.current) setPhase('idle')
      else if (heard.audio) void send({ messages: base(), audio: await blobToBase64(heard.audio) })
      else if (heard.text) sendText(heard.text)
      else { setPhase('idle'); setError({ key: 'didntCatch' }) }
    } catch {
      setMic('denied')
      setPhase('idle')
    }
  }

  /** A photo sent in the chat: Hamna says what paper it is, whether it's expired, and ticks it on the list. */
  async function sendPhoto(file: File | undefined) {
    if (!file || phase === 'thinking') return
    if (phase === 'speaking') stopSpeaking()
    const messages: Entry[] = [...base(), { role: 'user', text: t('photoSent'), image: URL.createObjectURL(file) }]
    setEntries(messages)
    setPhase('thinking')
    setError(null)
    try {
      const r = await api.photo(await shrink(file), caseValue?.token)
      const parts: string[] = []
      if (r.doc_type === 'not_a_document') parts.push(t('photoNotDoc'))
      else if (r.status === 'unclear') parts.push(t('resUnclear'))
      else {
        parts.push(`${t('photoLooksLike')} ${DOC_NAME[r.doc_type]?.[lang === 'ur' ? 0 : 1] ?? r.doc_type}.`)
        const expired = r.status === 'expired' || r.status === 'expired_ok'
        if (r.expiry_date) parts.push(`${t(expired ? 'photoExpiredOn' : 'photoValidTill')} ${formatDate(r.expiry_date, lang)}.`)
        if (r.item_key) {
          if (RESULT[r.status]) parts.push(t(RESULT[r.status]!))
          if (r.status === 'have' || r.status === 'expired_ok') parts.push(t('photoTicked'))
        } else if (caseValue) parts.push(t('photoNotOnList'))
        else if (expired) parts.push(t('photoExpiredHint'))
      }
      const text = parts.join(' ')
      setEntries([...messages, { role: 'agent', text }])
      if (r.case) setCaseValue(r.case)
      setPhase('speaking')
      await speak(text, lang)
      setPhase(ph => (ph === 'speaking' ? 'idle' : ph))
    } catch (e) {
      setError({ key: errorKey(e instanceof ApiError ? e.code : '') })
      setPhase('idle')
    }
  }

  async function openMore() {
    setMoreOpen(o => !o)
    if (!services.length) setServices(await api.services().catch(() => []))
  }

  const statusKey: Key = { idle: 'speak', listening: 'listening', thinking: 'thinking', speaking: 'speaking' }[phase] as Key
  const mood: Mood = phase === 'idle' ? (caseValue ? 'happy' : 'idle') : phase

  // The one marigold element on the page: always sits on a night surface (marigold on cream is only 2:1).
  const speakButton = (size: 'lg' | 'md') => (
    <div className="flex flex-col items-center gap-1">
      <div className="relative grid place-items-center">
        {(phase === 'listening' || phase === 'speaking') && (
          <span aria-hidden className={`absolute inset-0 rounded-full border-4 pulse-ring ${phase === 'listening' ? 'border-pink' : 'border-accent-bright'}`} />
        )}
        {phase === 'thinking' && <span aria-hidden className="absolute -inset-1.5 rounded-full border-4 border-night-2 border-t-accent-bright spin" />}
        <button
          type="button"
          onClick={onSpeak}
          disabled={mic !== 'ok'}
          aria-label={t('speak')}
          className={`${size === 'lg' ? 'w-28 h-28' : 'w-16 h-16'} rounded-full ${phase === 'listening' ? 'bg-pink' : 'bg-accent-bright'} text-ink grid place-items-center
            shadow-[0_0_0_10px_rgb(245_184_61/.16),0_10px_30px_rgb(0_0_0/.35)] transition-transform duration-150 hover:scale-105 active:scale-95
            disabled:bg-night-2 disabled:text-on-night-muted disabled:shadow-none disabled:hover:scale-100`}
        >
          {mic !== 'ok' ? <MicOff className="w-10 h-10" aria-hidden />
            : <Mic className={size === 'lg' ? 'w-12 h-12' : 'w-8 h-8'} strokeWidth={2.25} aria-hidden />}
        </button>
      </div>
      {size === 'lg' && <p className="t-lg font-bold mt-1" aria-live="polite">{t(statusKey)}</p>}
    </div>
  )

  const tiles = (
    <div className="flex flex-col gap-3 w-full">
      <h2 className="t-xl font-bold">{t('pickTask')}</h2>
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {TILES.map(({ icon: Icon, ur, en }) => (
          <button key={en} type="button" onClick={() => sendText(lang === 'ur' ? ur : en)} disabled={phase === 'thinking'}
            className="group min-h-16 p-3 rounded-[var(--radius-md)] bg-surface border border-line shadow-[var(--shadow-card)] text-start flex items-center gap-3 t-lg
              transition-colors duration-150 hover:border-primary hover:bg-primary-soft disabled:opacity-60">
            <span className="w-11 h-11 shrink-0 rounded-[var(--radius-sm)] bg-primary-soft text-primary grid place-items-center transition-colors duration-150 group-hover:bg-primary group-hover:text-white">
              <Icon className="w-6 h-6" aria-hidden />
            </span>
            {lang === 'ur' ? ur : en}
          </button>
        ))}
      </div>
      <button type="button" onClick={openMore} aria-expanded={moreOpen}
        className="self-start min-h-12 px-4 rounded-full border border-line bg-surface inline-flex items-center gap-2 t-base font-bold hover:border-primary">
        <Ellipsis className="w-5 h-5 text-primary" aria-hidden />{t('more')}
        <ChevronDown className={`w-4 h-4 transition-transform duration-150 ${moreOpen ? 'rotate-180' : ''}`} aria-hidden />
      </button>
      {moreOpen && (
        <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
          {services.map(s => (
            <li key={s.id}>
              <button type="button" onClick={() => sendText(lang === 'ur' ? s.name_ur : s.name_en)}
                className="w-full min-h-12 px-3 rounded-[var(--radius-sm)] bg-primary-soft text-primary text-start t-base font-bold hover:bg-primary hover:text-white transition-colors duration-150">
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
        <button type="button" onClick={() => send(error.retry!)} className="min-h-11 px-4 rounded-full bg-surface border border-line t-base font-bold text-ink">{t('tryAgain')}</button>
      )}>
      {t(error.key)}
    </Notice>
  )

  const micNotice = mic !== 'ok' && <Notice tone="warn">{t('micDenied')}</Notice>

  if (!started) {
    return (
      <div className="relative isolate min-h-dvh flex flex-col">
        <Smudge />
        <TopBar />
        <main className="flex-1 w-full flex flex-col gap-12 lg:gap-16 pb-12">
          {/* Hero: night surface, jaali dots, one marigold action */}
          <section className="px-4 lg:px-8">
            <div className="on-night relative overflow-hidden rounded-[var(--radius-lg)] bg-night max-w-[1200px] mx-auto">
              <div aria-hidden className="absolute inset-0 jaali jaali-fade" />
              <div className="relative grid lg:grid-cols-[1.15fr_.85fr] gap-10 px-5 py-8 lg:p-12 items-center">
                <div className="flex flex-col items-center lg:items-start text-center lg:text-start gap-4">
                  <div className="flex items-center gap-3">
                    <Avatar mood={mood} size={56} onDark />
                    <p className="eyebrow text-accent-bright">{t('tagline')}</p>
                  </div>
                  <h1 className="t-3xl font-bold max-w-[16ch] lg:max-w-[18ch]">
                    {t('headline')} <span className="mark">{t('headlineMark')}</span>
                  </h1>
                  <p className="pill t-base rounded-full bg-night-2 px-4 py-1 inline-flex items-center gap-2">
                    <CheckCircle2 className="w-5 h-5 text-accent-bright shrink-0" aria-hidden />{t('free')}
                  </p>
                  <div className="py-4 lg:ps-6">{speakButton('lg')}</div>
                  <p className="t-base text-on-night-muted">{t('hint')}</p>
                  {micNotice}
                  {errorBox}
                  {typing ? <div className="w-full max-w-md">{textForm}</div> : (
                    <button type="button" onClick={() => setTyping(true)} className="min-h-11 px-4 rounded-full border border-on-night-muted/40 inline-flex items-center gap-2 t-base hover:bg-night-2">
                      <Keyboard className="w-5 h-5" aria-hidden />{t('typeInstead')}
                    </button>
                  )}
                </div>
                <ExamplePreview />
              </div>
            </div>
          </section>

          <section className="px-4 lg:px-8 w-full max-w-[1200px] mx-auto">{tiles}</section>

          <HowItWorks />

          <section className="px-4 lg:px-8 w-full max-w-[1200px] mx-auto">
            <ul className="grid gap-6 md:grid-cols-3 border-t border-line">
              {([
                ['promiseFree', 'promiseFreeD', CheckCircle2],
                ['promiseSources', 'promiseSourcesD', ShieldCheck],
                ['promisePrivate', 'promisePrivateD', IdCard],
              ] as const).map(([title, desc, Icon]) => (
                <li key={title} className="pt-5 flex flex-col gap-1">
                  <p className="eyebrow text-primary inline-flex items-center gap-2"><Icon className="w-4 h-4" aria-hidden />{t(title)}</p>
                  <p className="t-lg">{t(desc)}</p>
                </li>
              ))}
            </ul>
          </section>

          <footer className="px-4 lg:px-8 w-full max-w-[1200px] mx-auto">
            <p className="t-sm text-muted">{t('footer')}{' '}<a href="/sources" className="text-primary underline underline-offset-4">{t('officialSites')}</a></p>
          </footer>
        </main>
      </div>
    )
  }

  const lastAgent = entries.map(e => e.role).lastIndexOf('agent')

  return (
    <div className="relative isolate min-h-dvh flex flex-col">
        <Smudge />
      <TopBar back="/" mood={mood} />
      <main className={`flex-1 w-full max-w-[1200px] mx-auto px-4 lg:px-8 grid grid-cols-1 gap-6 lg:gap-10 ${caseValue ? 'lg:grid-cols-2' : 'max-w-[760px]'}`}>
        <section className="flex flex-col gap-4 pt-2" aria-label={t('speak')}>
          {entries.map((e, i) => <Bubble key={i} entry={e} latest={i === lastAgent} />)}
          {(phase === 'listening' || voicePending) && (
            <p className="fade-up self-end max-w-[85%] rounded-[var(--radius-lg)] rounded-ee-[6px] bg-pink-soft border-2 border-dashed border-pink text-ink px-4 py-2 t-base inline-flex items-center gap-2" aria-live="polite">
              <Mic className="w-5 h-5 text-pink-deep shrink-0" aria-hidden />
              {live ? <span lang={scriptOf(live).lang} className="t-base"><Text text={live} /></span> : <span className="dots text-pink-deep" aria-label={t('listening')}><span /> <span /> <span /></span>}
            </p>
          )}
          {phase === 'thinking' && (
            <div className="fade-up self-start flex items-center gap-2">
              <Avatar mood="thinking" size={24} className="shrink-0" />
              <span className="rounded-[var(--radius-lg)] rounded-ss-[6px] bg-surface border border-line shadow-[var(--shadow-card)] px-4 min-h-11 inline-flex items-center gap-3 t-sm text-muted">
                <span className="dots text-primary" aria-hidden><span /> <span /> <span /></span>{t('thinking')}
              </span>
            </div>
          )}
          {errorBox}
          {micNotice}
          {mic !== 'ok' && tiles}
          <div className="flex-1" />
          {/* Dock: sticky (in the flow), so it never covers the last message */}
          <div className="on-night sticky bottom-3 z-10 rounded-[var(--radius-lg)] bg-night shadow-[0_12px_40px_rgb(11_61_53/.35)] p-3 flex flex-col gap-3 mb-3">
            {caseValue && (
              <a href={`/case/${caseValue.token}`} className="lg:hidden fade-up rounded-[var(--radius-md)] bg-bg text-ink px-4 min-h-14 flex items-center gap-3 t-lg font-bold">
                <span className="w-9 h-9 rounded-full bg-success-soft text-success grid place-items-center shrink-0"><ListChecks className="w-5 h-5" aria-hidden /></span>
                <span className="flex-1 t-base">{t('checklistReady')}</span>
                <span className="inline-flex items-center gap-1 text-primary">{t('open')}<ArrowLeft className="w-5 h-5 ltr:rotate-180" aria-hidden /></span>
              </a>
            )}
            {phase === 'listening' ? (
              /* Listening bar: red dot, timer, live words, Cancel and Send (the mic itself never turns into a stop button) */
              <div className="flex items-center gap-3 rounded-[var(--radius-md)] bg-night-2 ring-2 ring-[#ff5a5a]/60 ps-4 pe-2 min-h-16">
                <span aria-hidden className="w-3 h-3 rounded-full bg-[#ff5a5a] shrink-0 pulse-dot" />
                <span className="num font-bold t-base shrink-0">{Math.floor(secs / 60)}:{String(secs % 60).padStart(2, '0')}</span>
                <span className="flex-1 min-w-0 truncate t-sm text-on-night-muted" aria-live="polite">{live ? <Text text={live} /> : t('listenHint')}</span>
                <button type="button" onClick={() => { cancelled.current = true; rec.current?.stop() }}
                  className="min-h-11 px-3 rounded-full t-sm font-bold text-on-night hover:bg-night">{t('cancel')}</button>
                <button type="button" onClick={() => rec.current?.stop()} aria-label={t('send')}
                  className="min-h-12 min-w-12 rounded-[var(--radius-md)] bg-pink text-ink grid place-items-center hover:brightness-105">
                  <Send className="w-5 h-5 rtl:-scale-x-100" aria-hidden />
                </button>
              </div>
            ) : (
            <div className="flex items-center gap-4 px-1">
              {speakButton('md')}
              <div className="flex-1 min-w-0" aria-live="polite">
                <p className="t-lg font-bold truncate">{t(statusKey)}</p>
                {phase === 'speaking' ? (
                  <button type="button" onClick={() => { stopSpeaking(); setPhase('idle') }}
                    className="min-h-9 -ms-1 px-2 rounded-full t-sm text-on-night-muted inline-flex items-center gap-1.5 hover:bg-night-2 hover:text-on-night">
                    <Square className="w-3.5 h-3.5" fill="currentColor" aria-hidden />{t('stopAudio')}
                  </button>
                ) : <p className="t-sm text-on-night-muted truncate">{phase === 'idle' ? t('tapToTalk') : '\u00a0'}</p>}
              </div>
              <button type="button" onClick={() => setTyping(v => !v)} aria-label={t('typeInstead')} aria-pressed={typing}
                className="min-h-12 min-w-12 rounded-full border border-on-night-muted/40 grid place-items-center hover:bg-night-2 aria-pressed:bg-night-2 aria-pressed:border-pink">
                <Keyboard className="w-6 h-6" aria-hidden />
              </button>
              <label aria-label={t('sendPhoto')} title={t('sendPhoto')}
                className="min-h-12 min-w-12 rounded-full bg-pink text-ink grid place-items-center cursor-pointer hover:brightness-105 has-[:focus-visible]:outline has-[:focus-visible]:outline-3 has-[:focus-visible]:outline-accent-bright">
                <Camera className="w-6 h-6" aria-hidden />
                <input type="file" accept="image/*" className="sr-only" disabled={phase === 'thinking'}
                  onChange={e => { void sendPhoto(e.target.files?.[0]); e.target.value = '' }} />
              </label>
            </div>
            )}
            {typing && textForm}
          </div>
        </section>
        {caseValue && (
          <aside className="hidden lg:block pb-8">
            <div className="sticky top-[84px] max-h-[calc(100dvh-100px)] overflow-y-auto pe-2 -me-2 flex flex-col gap-4">
              <CaseView value={caseValue} onChange={setCaseValue} compact />
              <a href={`/case/${caseValue.token}`} className="self-start inline-flex min-h-12 items-center gap-2 px-5 rounded-full bg-primary text-white t-base font-bold hover:bg-night">
                {t('open')} · {t('yourChecklist')}<ArrowLeft className="w-5 h-5 ltr:rotate-180" aria-hidden />
              </a>
            </div>
          </aside>
        )}
      </main>
    </div>
  )
}

/** A static, labelled example of the result: shows what you get before you speak (melon.surf's "product in the hero"). */
function ExamplePreview() {
  const { t } = useLang()
  const rows: [Key, boolean][] = [['exOldCnic', true], ['exFatherCnic', true], ['exMotherCnic', true], ['exBirth', false]]
  return (
    <figure aria-label={t('example')} className="hidden lg:block relative text-ink">
      <div className="absolute -inset-3 rotate-2 rounded-[var(--radius-lg)] bg-night-2" aria-hidden />
      <div className="relative rounded-[var(--radius-lg)] bg-bg p-5 flex flex-col gap-3 shadow-[0_20px_50px_rgb(0_0_0/.35)]">
        <div className="flex items-center justify-between gap-2">
          <p className="t-lg font-bold">{t('exampleTitle')}</p>
          <span className="eyebrow rounded-full bg-accent-soft text-warn px-3 [&:lang(ur)]:bg-transparent [&:lang(ur)]:px-0">{t('example')}</span>
        </div>
        <p className="t-sm font-bold rounded-full bg-primary-soft text-primary px-3 self-start [&:lang(ur)]:bg-transparent [&:lang(ur)]:px-0">
          <span className="num">3</span> {t('ready')} · <span className="num">1</span> {t('toGetFirst')}
        </p>
        <ul className="flex flex-col gap-2">
          {rows.map(([k, ok]) => (
            <li key={k} className={`flex items-center justify-between gap-2 rounded-[var(--radius-md)] bg-surface border border-line border-s-4 px-3 py-1.5 ${ok ? 'border-s-success' : 'border-s-danger'}`}>
              <span className="t-base">{t(k)}</span>
              {ok
                ? <span className="inline-flex items-center gap-1 t-sm font-bold text-success"><CheckCircle2 className="w-4 h-4" aria-hidden />{t('haveIt')}</span>
                : <span className="inline-flex items-center gap-1 t-sm font-bold text-danger"><XCircle className="w-4 h-4" aria-hidden />{t('missing')}</span>}
            </li>
          ))}
        </ul>
        <div className="flex items-center justify-between rounded-[var(--radius-md)] bg-accent-soft px-3 py-2">
          <span className="t-sm">{t('fee')} ({t('normal')})</span>
          <span className="t-xl font-bold num">Rs 400</span>
        </div>
      </div>
    </figure>
  )
}

function HowItWorks() {
  const { t } = useLang()
  const steps: [Key, Key, typeof Mic][] = [['how1', 'how1d', Mic], ['how2', 'how2d', ListChecks], ['how3', 'how3d', Camera]]
  return (
    <section className="px-4 lg:px-8 w-full max-w-[1200px] mx-auto flex flex-col gap-4" aria-labelledby="how">
      <h2 id="how" className="t-xl font-bold">{t('howTitle')}</h2>
      <ol className="grid gap-4 md:grid-cols-3">
        {steps.map(([title, desc, Icon], i) => (
          <li key={title} className="relative overflow-hidden rounded-[var(--radius-md)] bg-surface border border-line shadow-[var(--shadow-card)] p-4 md:p-5 flex md:flex-col gap-3 md:gap-3 items-start">
            <span aria-hidden className="absolute -top-4 -end-2 num font-bold text-[96px] leading-none text-sunk select-none">{i + 1}</span>
            <span className="relative w-12 h-12 shrink-0 rounded-full bg-night text-accent-bright grid place-items-center">
              <Icon className="w-6 h-6" aria-hidden />
            </span>
            <div className="relative flex flex-col gap-1">
              <p className="t-lg font-bold">{t(title)}</p>
              <p className="t-base text-muted">{t(desc)}</p>
            </div>
          </li>
        ))}
      </ol>
    </section>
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
        className="flex-1 min-w-0 min-h-12 px-4 rounded-full border border-line bg-surface text-ink t-base placeholder:text-muted" />
      <button type="submit" disabled={disabled || !text.trim()} aria-label={t('send')}
        className="min-h-12 min-w-12 rounded-full bg-accent-bright text-ink grid place-items-center disabled:bg-night-2 disabled:text-on-night-muted">
        <Send className="w-5 h-5 rtl:-scale-x-100" aria-hidden />
      </button>
    </form>
  )
}

/** What the agent did for one answer, folded into the answer card's footer. */
function ToolTrace({ trace, open }: { trace: ToolCall[]; open: boolean }) {
  const { lang, t } = useLang()
  const seen = new Set<string>()
  const calls = trace.filter(c => { const k = c.label_en; if (seen.has(k)) return false; seen.add(k); return true })
  const ok = calls.filter(c => c.ok).length
  return (
    <details open={open} className="group w-full">
      <summary className="min-h-9 flex items-center gap-2 cursor-pointer list-none t-sm text-muted hover:text-ink w-fit">
        <span className="flex -space-x-1 rtl:space-x-reverse" aria-hidden>
          {calls.slice(0, 5).map((c, i) => {
            const Icon = TOOL_ICON[c.tool] ?? CheckCircle2
            return <span key={i} className="w-6 h-6 rounded-full bg-primary-soft text-primary border-2 border-surface grid place-items-center"><Icon className="w-3 h-3" /></span>
          })}
        </span>
        <span><span className="num">{ok}</span> {t('toolsDone')}</span>
        <ChevronDown className="w-4 h-4 transition-transform duration-150 group-open:rotate-180" aria-hidden />
      </summary>
      <ul className="mt-1 ps-1 flex flex-col gap-0.5 border-s-2 border-pink-soft">
        {calls.map((c, i) => {
          const Icon = TOOL_ICON[c.tool] ?? CheckCircle2
          return (
            <li key={i} className="fade-up t-sm flex items-center gap-2 ps-2" style={{ animationDelay: `${i * 90}ms` }}>
              {c.ok ? <CheckCircle2 className="w-4 h-4 text-success shrink-0" aria-hidden /> : <TriangleAlert className="w-4 h-4 text-warn shrink-0" aria-hidden />}
              <Icon className="w-4 h-4 text-muted shrink-0" aria-hidden />
              <Text text={lang === 'ur' ? c.label_ur : c.label_en} />
            </li>
          )
        })}
      </ul>
    </details>
  )
}

/** Script of a piece of text, whatever the page language: Urdu gets Nastaliq + RTL + tall lines, English/Roman Urdu the Latin font + LTR. */
const scriptOf = (text: string) => (scriptLang(text) === 'ur' ? { lang: 'ur', dir: 'rtl' } : { lang: 'en', dir: 'ltr' })

function Text({ text }: { text: string }) {
  return <span {...scriptOf(text)} className="min-w-0">{text}</span>
}

function Bubble({ entry, latest }: { entry: Entry; latest: boolean }) {
  const { lang, t } = useLang()
  if (entry.role === 'user') {
    return (
      <p lang={scriptOf(entry.text).lang} className="fade-up self-end flex flex-col gap-2 max-w-[85%] rounded-[var(--radius-lg)] rounded-ee-[6px] bg-pink text-ink px-4 py-2 t-base shadow-[0_4px_14px_rgb(184_50_111/.18)]">
        {entry.image && <img src={entry.image} alt="" className="w-44 h-28 object-cover rounded-[var(--radius-md)] border-2 border-surface" />}
        <Text text={entry.text} />
      </p>
    )
  }
  return (
    <div className="fade-up self-start max-w-[97%] flex gap-1 items-end">
      <Avatar mood="idle" size={24} className="shrink-0 mb-0.5 avatar-still" />
      <div className="min-w-0 rounded-[var(--radius-lg)] rounded-es-[6px] bg-surface border border-line shadow-[var(--shadow-card)] overflow-hidden">
        <p lang={scriptOf(entry.text).lang} className="px-4 py-2 t-base"><Text text={entry.text} /></p>
        <div className="px-3 py-1.5 bg-bg/70 border-t border-line flex flex-col gap-1">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <button type="button" onClick={() => speak(entry.text, lang)}
                className="min-h-10 ps-2 pe-3 rounded-full bg-primary-soft text-primary t-sm font-bold inline-flex items-center gap-1.5 hover:bg-primary hover:text-white transition-colors duration-150">
                <Play className="w-4 h-4 rtl:-scale-x-100" fill="currentColor" aria-hidden />{t('listen')}
              </button>
              {entry.fact && <FactCheckBadge fact={entry.fact} />}
              {entry.sources?.map(s => (
                <a key={s.url} href={s.url} target="_blank" rel="noreferrer" className="latin t-sm text-primary underline underline-offset-4 inline-flex items-center min-h-9">{s.title}</a>
              ))}
            </div>
            {!!entry.trace?.length && <ToolTrace trace={entry.trace} open={latest && matchMedia('(min-width: 1024px)').matches} />}
            {entry.details && (entry.details.services.length > 0 || entry.details.web.length > 0) && <FullAnswer details={entry.details} />}
        </div>
      </div>
    </div>
  )
}

/** The long answer (like a government website's page): shown on request, never read aloud. All from the hand-checked KB. */
function FullAnswer({ details }: { details: Details }) {
  const { t, pick, lang } = useLang()
  const speeds = ['normal', 'urgent', 'executive'] as const
  return (
    <details className="group w-full">
      <summary className="min-h-10 flex items-center gap-2 cursor-pointer list-none t-sm font-bold text-primary w-fit">
        <ListChecks className="w-4 h-4" aria-hidden />{t('fullAnswer')}
        <ChevronDown className="w-4 h-4 transition-transform duration-150 group-open:rotate-180" aria-hidden />
      </summary>
      <div className="flex flex-col gap-5 pt-2 pb-1">
        {details.services.map(s => {
          const variants = [...new Set(s.fees.map(f => f.variant))]
          const cols = speeds.filter(sp => s.fees.some(f => f.speed === sp))
          return (
            <section key={s.id} className="flex flex-col gap-2">
              <h3 className="t-lg font-bold">{pick(s, 'name')} <span className="t-sm text-muted latin font-normal">· {s.agency}</span></h3>
              <p className="t-sm">{pick(s, 'summary')}</p>
              <h4 className="eyebrow text-pink-deep">{t('papers')}</h4>
              <ul className="list-disc ps-5 t-sm">
                {s.documents.map(d => <li key={d.name_en}>{pick(d, 'name')}{d.optional && <span className="text-muted"> ({t('optional')})</span>}</li>)}
              </ul>
              {cols.length > 0 && (
                <>
                  <h4 className="eyebrow text-pink-deep">{t('fee')}</h4>
                  <div className="overflow-x-auto rounded-[var(--radius-sm)] border border-line">
                    <table className="w-full t-sm text-start">
                      <thead className="bg-sunk">
                        <tr>
                          <th className="px-2 py-1 text-start font-bold">{t('type')}</th>
                          {cols.map(sp => <th key={sp} className="px-2 py-1 text-start font-bold">{t(sp)}</th>)}
                        </tr>
                      </thead>
                      <tbody>
                        {variants.map(v => (
                          <tr key={v} className="border-t border-line">
                            <td className="px-2 py-1 latin">{v || '—'}</td>
                            {cols.map(sp => {
                              const f = s.fees.find(x => x.variant === v && x.speed === sp)
                              return <td key={sp} className="px-2 py-1 whitespace-nowrap">{f ? <><span className="num font-bold">{f.amount === 0 ? t('free0') : formatRs(f.amount)}</span><br /><span className="text-muted"><span className="num">{f.days}</span> {t('days')}</span></> : '—'}</td>
                            })}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </>
              )}
              {pick(s, 'fee_note') && <p className="t-sm text-muted">{pick(s, 'fee_note')}</p>}
              <h4 className="eyebrow text-pink-deep">{t('steps')}</h4>
              <ol className="list-decimal ps-5 t-sm flex flex-col gap-1">
                {(lang === 'ur' ? s.steps_ur : s.steps_en).map(step => <li key={step}>{step}</li>)}
              </ol>
              <SourceLine sources={s.sources} lastVerified={s.last_verified} />
            </section>
          )
        })}
        {details.web.map((w, i) => (
          <section key={i} className="flex flex-col gap-1">
            <h4 className="eyebrow text-pink-deep">{t('fromWeb')}</h4>
            <p lang="en" dir="ltr" className="t-sm whitespace-pre-line">{w}</p>
          </section>
        ))}
      </div>
    </details>
  )
}
