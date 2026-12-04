import { Banknote, Camera, CheckCircle2, ChevronDown, Circle, Clock, Copy, FileText, ImageUp, Loader2, MapPin, MessageCircle, Navigation, Phone, Volume2, XCircle } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { api, ApiError, type Case, type Item, type Place, type ServiceBrief, type Status } from '../api'
import { speak } from '../audio'
import { formatRs, scriptLang, useLang } from '../i18n'
import { SampleDrawing, SampleImage } from './SampleImage'
import { Card, FactCheckBadge, Notice, SourceLine, StatusBadge } from './ui'

const READY: Status[] = ['have', 'expired_ok']
const CITIES = [['لاہور', 'Lahore'], ['گوجرانوالہ', 'Gujranwala'], ['کراچی', 'Karachi'], ['اسلام آباد', 'Islamabad']] as const

let servicesCache: Promise<ServiceBrief[]> | null = null
const allServices = () => (servicesCache ??= api.services())

export function CaseView({ value, onChange, compact = false }: { value: Case; onChange: (c: Case) => void; compact?: boolean }) {
  const { t, pick, lang } = useLang()
  const [snapItem, setSnapItem] = useState<Item | null>(null)
  const [missingItem, setMissingItem] = useState<Item | null>(null)
  const [copied, setCopied] = useState(false)

  const required = value.items.filter(i => !i.optional)
  const ready = required.filter(i => READY.includes(i.status)).length
  const missing = required.filter(i => i.status === 'missing').length
  const checked = required.filter(i => i.status !== 'unchecked').length
  const link = `${location.origin}/case/${value.token}`
  const title = value.services.map(s => pick(s, 'name')).join(' + ')

  const markMissing = async (item: Item) => {
    onChange(await api.setItemStatus(value.token, item.key, 'missing'))
    setMissingItem(item)
  }

  const summaryText = () => {
    const lines = [`${t('yourChecklist')}: ${title}`, ...value.items.map(i => `• ${pick(i, 'name')}`)]
    for (const f of value.fees) if (f.rows[0]) lines.push(`${t('fee')}: ${formatRs(f.rows[0].amount)}`)
    return lines.join('\n')
  }

  const total = required.length
  const nextKey = required.find(i => i.status === 'unchecked')?.key
  const unchecked = total - checked
  const lead = total > 0 && ready === total ? t('allReady') : missing > 0 ? t('caseLeadMissing') : t('caseLeadCheck')

  return (
    <div className="flex flex-col gap-5">
      {/* Summary: the main point first, on the night surface */}
      <section className="on-night relative overflow-hidden rounded-[var(--radius-lg)] bg-night p-5" aria-live="polite">
        <div aria-hidden className="absolute inset-0 jaali jaali-fade" />
        <div className="relative flex items-center gap-4">
          <ProgressRing value={ready} total={total} />
          <div className="flex-1 min-w-0 flex flex-col gap-1">
            <p className="eyebrow text-accent-bright">{t('yourChecklist')}</p>
            {compact ? <h2 className="t-xl font-bold">{title}</h2> : <h1 className="t-xl font-bold">{title}</h1>}
          </div>
        </div>
        <p className="relative t-lg font-bold mt-3">{lead}</p>
        <div className="relative flex flex-wrap items-center gap-2 mt-3">
          <Chip icon={<CheckCircle2 className="w-4 h-4" aria-hidden />} cls="bg-success-soft text-success"><span className="num">{ready}</span> {t('ready')}</Chip>
          {missing > 0 && <Chip icon={<XCircle className="w-4 h-4" aria-hidden />} cls="bg-danger-soft text-danger"><span className="num">{missing}</span> {t('toGetFirst')}</Chip>}
          {unchecked > 0 && <Chip icon={<Circle className="w-4 h-4" aria-hidden />} cls="bg-night-2 text-on-night"><span className="num">{unchecked}</span> {t('notCheckedYet')}</Chip>}
          <FactCheckBadge fact={value.fact_check} lastVerified={value.services.every(s => s.verified) ? value.services[0]?.last_verified : null} />
        </div>
      </section>

      {/* One calm card per task: papers as rows, the fee in the header, details folded away */}
      {value.services.map(s => (
        <section key={s.id} className="rounded-[var(--radius-lg)] bg-surface border border-line shadow-[var(--shadow-card)] overflow-hidden">
          <header className="px-4 pt-4 pb-3 flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
            <h2 className="t-lg font-bold flex items-center gap-2 min-w-0">
              <span className="w-9 h-9 rounded-full bg-pink-soft text-pink-deep grid place-items-center shrink-0"><FileText className="w-5 h-5" aria-hidden /></span>
              {pick(s, 'name')}
            </h2>
            <FeeStrip caseValue={value} serviceId={s.id} />
          </header>
          <p className="px-4 eyebrow text-muted">{t('papers')}</p>
          <ul className="px-2 pb-2 flex flex-col">
            {value.items.filter(i => i.service_id === s.id).map(item => (
              <ChecklistItem key={item.key} item={item} next={item.key === nextKey}
                onSnap={() => setSnapItem(item)} onMissing={() => markMissing(item)} onHowTo={() => setMissingItem(item)} />
            ))}
          </ul>
          {!compact && (
            <div className="border-t border-line bg-bg/60 px-4 py-2 flex flex-col">
              <details className="group">
                <summary className="min-h-12 flex items-center justify-between gap-2 cursor-pointer list-none t-base font-bold">
                  {t('steps')}
                  <ChevronDown className="w-5 h-5 text-muted transition-transform duration-150 group-open:rotate-180" aria-hidden />
                </summary>
                <ol className="flex flex-col pb-2">
                  {(lang === 'ur' ? s.steps_ur : s.steps_en).map((step, i, all) => (
                    <li key={step} className="flex gap-3">
                      <span className="flex flex-col items-center">
                        <span className="w-7 h-7 rounded-full bg-primary text-white num t-sm font-bold grid place-items-center shrink-0">{i + 1}</span>
                        {i < all.length - 1 && <span aria-hidden className="w-0.5 flex-1 bg-line my-1" />}
                      </span>
                      <span className="t-base pb-3">{step}</span>
                    </li>
                  ))}
                </ol>
              </details>
              <div className="border-t border-line py-2"><OfficeCard serviceId={s.id} /></div>
              <div className="border-t border-line pt-1"><SourceLine sources={s.sources} lastVerified={s.last_verified} /></div>
            </div>
          )}
        </section>
      ))}

      {!compact && (
        <Card className="flex flex-col gap-3 bg-primary-soft border-transparent">
          <p className="t-lg font-bold">{t('keepList')}</p>
          <div className="flex flex-wrap gap-2">
            <ActionButton primary href={`https://wa.me/?text=${encodeURIComponent(`${summaryText()}\n${link}`)}`} icon={<MessageCircle className="w-5 h-5" aria-hidden />}>{t('sendWhatsApp')}</ActionButton>
            <ActionButton onClick={() => speak(summaryText(), lang)} icon={<Volume2 className="w-5 h-5" aria-hidden />}>{t('listen')}</ActionButton>
            <ActionButton onClick={async () => { await navigator.clipboard.writeText(link); setCopied(true) }} icon={<Copy className="w-5 h-5" aria-hidden />}>
              {copied ? t('copied') : t('copyLink')}
            </ActionButton>
          </div>
          <p className="t-sm text-muted">{t('showAtCounter')}</p>
        </Card>
      )}

      {snapItem && <SnapSheet token={value.token} item={snapItem} onClose={() => setSnapItem(null)} onChange={onChange} />}
      {missingItem && <MissingSheet item={missingItem} onClose={() => setMissingItem(null)} />}
    </div>
  )
}

function ProgressRing({ value, total }: { value: number; total: number }) {
  const { t } = useLang()
  const r = 30, c = 2 * Math.PI * r
  const pct = total ? value / total : 0
  return (
    <div className="relative w-20 h-20 shrink-0" role="img" aria-label={`${value} / ${total} ${t('ready')}`}>
      <svg viewBox="0 0 72 72" className="w-20 h-20 -rotate-90" aria-hidden>
        <circle cx="36" cy="36" r={r} fill="none" strokeWidth="7" className="ring-track" />
        <circle cx="36" cy="36" r={r} fill="none" strokeWidth="7" strokeLinecap="round" className="ring-value"
          strokeDasharray={c} strokeDashoffset={c * (1 - pct)} />
      </svg>
      <span className="absolute inset-0 grid place-items-center num font-bold t-lg" aria-hidden>{value}/{total}</span>
    </div>
  )
}

function Chip({ icon, cls, children }: { icon: React.ReactNode; cls: string; children: React.ReactNode }) {
  return <span className={`pill inline-flex items-center gap-1 rounded-full px-3 t-sm font-bold ${cls}`}>{icon}{children}</span>
}

const STRIPE: Record<Status, string> = {
  unchecked: 'border-s-line', have: 'border-s-success', expired_ok: 'border-s-success', missing: 'border-s-danger',
  wrong_type: 'border-s-danger', expired: 'border-s-warn', unclear: 'border-s-warn',
}

function ChecklistItem({ item, next, onSnap, onMissing, onHowTo }: { item: Item; next: boolean; onSnap: () => void; onMissing: () => void; onHowTo: () => void }) {
  const { t, pick } = useLang()
  const bad = item.status === 'missing' || item.status === 'wrong_type' || item.status === 'expired'
  return (
    <li className={`fade-up rounded-[var(--radius-md)] p-2 flex gap-3 border-s-4 ${next ? 'bg-pink-soft border-s-pink' : `${STRIPE[item.status]} border-s-transparent`}
      [&+&]:mt-1`}>
      <SampleImage kind={item.sample} label={pick(item, 'name')} />
      <div className="flex-1 min-w-0 flex flex-col gap-1">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <p className="t-base font-bold">{pick(item, 'name')}</p>
          {next ? <span className="pill eyebrow rounded-full bg-night text-pink px-2 [&:lang(ur)]:text-pink-deep">{t('nextStep')}</span>
            : item.status !== 'unchecked' && <StatusBadge status={item.status} />}
        </div>
        <p className="t-sm text-muted">{item.optional && <>{t('optional')} · </>}{pick(item, 'why')}</p>
        <div className="flex flex-wrap items-center gap-x-1 gap-y-1">
          {!READY.includes(item.status) && (
            <button type="button" onClick={onSnap}
              className={`min-h-11 px-3 rounded-full t-sm font-bold inline-flex items-center gap-2 transition-colors duration-150
                ${next ? 'bg-primary text-white hover:bg-night' : 'border border-primary/40 text-primary hover:bg-primary-soft'}`}>
              <Camera className="w-4 h-4" aria-hidden />{t('checkPhoto')}
            </button>
          )}
          {item.status === 'unchecked' && (
            <button type="button" onClick={onMissing} className="min-h-11 px-3 rounded-full text-muted underline underline-offset-4 t-sm hover:text-ink">{t('dontHave')}</button>
          )}
          {bad && item.get_service && (
            <button type="button" onClick={onHowTo} className="min-h-11 px-3 rounded-full bg-danger text-white t-sm font-bold inline-flex items-center gap-2">
              <MapPin className="w-4 h-4" aria-hidden />{t('howToGet')}
            </button>
          )}
        </div>
      </div>
    </li>
  )
}

/** Fee and days as one pill in the task header. */
function FeeStrip({ caseValue, serviceId }: { caseValue: Case; serviceId: string }) {
  const { t, pick } = useLang()
  const fee = caseValue.fees.find(f => f.service_id === serviceId)
  if (!fee) return null
  const row = fee.rows[0]
  const label = row ? `${t('fee')} (${t((row.speed as 'normal' | 'urgent' | 'executive') ?? 'normal')}${fee.rows.length === 1 && row.variant ? ` · ${row.variant}` : ''})` : t('fee')
  return (
    <p className="inline-flex items-center gap-2 rounded-full bg-accent-soft ps-2 pe-3 min-h-10" title={`${label} · ${t('payAtOffice')}`}>
      <Banknote className="w-5 h-5 text-warn shrink-0" aria-hidden />
      <span className="sr-only">{label}</span>
      {row
        ? <><span className="t-lg font-bold num">{row.amount === 0 ? t('free0') : formatRs(row.amount)}</span>
            {row.days > 0 && <span className="t-sm text-warn"><span className="num">{row.days}</span> {t('days')}</span>}</>
        : <span className="t-sm font-bold">{pick(fee, 'note') || t('feeVaries')}</span>}
    </p>
  )
}

function OfficeCard({ serviceId }: { serviceId: string }) {
  const { t, lang } = useLang()
  const [found, setFound] = useState<{ maps_url: string; places: Place[] } | null>(null)
  const [busy, setBusy] = useState(false)
  const [denied, setDenied] = useState(false)
  const [failed, setFailed] = useState(false)
  const [last, setLast] = useState<{ loc: { lat: number; lng: number } | null; city: string } | null>(null)

  const load = async (loc: { lat: number; lng: number } | null, city = '') => {
    setLast({ loc, city })
    setBusy(true); setFailed(false)
    try { setFound(await api.office(serviceId, loc, city, lang)) } catch { setFailed(true) } finally { setBusy(false) }
  }
  // Language switched: ask Google again so names, addresses and hours come back in that language.
  useEffect(() => { if (last) void load(last.loc, last.city) }, [lang]) // eslint-disable-line react-hooks/exhaustive-deps

  const byLocation = () => {
    if (!('geolocation' in navigator)) return setDenied(true)
    setBusy(true)
    navigator.geolocation.getCurrentPosition(
      p => void load({ lat: p.coords.latitude, lng: p.coords.longitude }),
      () => { setBusy(false); setDenied(true) },
      { timeout: 10000 },
    )
  }

  return (
    <div className="flex flex-col gap-2">
      <div className="flex gap-3 items-start">
        <MapDoodle />
        <div className="flex-1 min-w-0 flex flex-col gap-1">
          <p className="t-base font-bold">{t('nearestOffice')}</p>
          {busy ? (
            <p className="t-sm text-muted inline-flex items-center gap-2"><Loader2 className="w-4 h-4 spin" aria-hidden />{t('findingOffices')}</p>
          ) : found ? (
            <div className="flex flex-wrap gap-x-3">
              {found.maps_url && <a href={found.maps_url} target="_blank" rel="noreferrer" className="t-sm text-primary underline underline-offset-4 min-h-9 inline-flex items-center">{t('seeAllMap')}</a>}
              <button type="button" onClick={() => { setFound(null); setDenied(false) }} className="t-sm text-muted underline underline-offset-4 min-h-9">{t('changePlace')}</button>
            </div>
          ) : denied ? (
            <div className="flex flex-col gap-1">
              <p className="t-sm text-muted">{t('pickCity')}</p>
              <div className="flex flex-wrap gap-2">
                {CITIES.map(([ur, en]) => (
                  <button key={en} type="button" onClick={() => load(null, en)} className="min-h-11 px-4 rounded-full border border-line bg-surface t-sm hover:border-primary">{lang === 'ur' ? ur : en}</button>
                ))}
              </div>
            </div>
          ) : (
            <div className="flex flex-col gap-1">
              <p className="t-sm text-muted">{t('allowLocation')}</p>
              <div className="flex flex-wrap gap-2">
                <button type="button" onClick={byLocation} className="min-h-11 px-4 rounded-full bg-primary text-white t-sm font-bold inline-flex items-center gap-2 hover:bg-night"><Navigation className="w-4 h-4" aria-hidden />{t('useLocation')}</button>
                <button type="button" onClick={() => setDenied(true)} className="min-h-11 px-4 rounded-full border border-line bg-surface t-sm">{t('pickCity')}</button>
              </div>
            </div>
          )}
          {failed && <p className="t-sm text-danger">{t('aiError')}</p>}
        </div>
      </div>
      {found && found.places.length > 0 && (
        <ul className="flex flex-col gap-2">
          {found.places.map(p => <PlaceRow key={p.name + p.address} place={p} />)}
        </ul>
      )}
    </div>
  )
}

/** One real office: open or closed now, today's hours, distance, and Directions / Call. */
function PlaceRow({ place: p }: { place: Place }) {
  const { t } = useLang()
  const today = p.hours[(new Date().getDay() + 6) % 7] // Google lists Monday first
  return (
    <li className="rounded-[var(--radius-md)] border border-line bg-surface p-3 flex flex-col gap-1">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <p lang={scriptLang(p.name)} className="t-base font-bold"><bdi>{p.name}</bdi></p>
        {p.open_now !== null && (
          <span className={`pill inline-flex items-center gap-1 rounded-full px-2 t-sm font-bold ${p.open_now ? 'bg-success-soft text-success' : 'bg-danger-soft text-danger'}`}>
            <Clock className="w-3.5 h-3.5" aria-hidden />{p.open_now ? t('openNow') : t('closedNow')}
          </span>
        )}
        {p.km !== null && <span className="t-sm text-muted"><span className="num">{p.km}</span> {t('kmAway')}</span>}
      </div>
      {p.address && <p lang={scriptLang(p.address)} dir="auto" className="t-sm text-muted [&:lang(ur)]:leading-7">{p.address}</p>}
      {today && <p className="t-sm"><span className="font-bold">{t('today')}:</span> <bdi>{today.replace(/^[^:]+:\s*/, '')}</bdi></p>}
      <div className="flex flex-wrap gap-2 mt-1">
        {p.maps_url && (
          <a href={p.maps_url} target="_blank" rel="noreferrer" className="min-h-11 px-4 rounded-full bg-primary text-white t-sm font-bold inline-flex items-center gap-2 hover:bg-night">
            <Navigation className="w-4 h-4" aria-hidden />{t('directions')}
          </a>
        )}
        {p.phone && (
          <a href={`tel:${p.phone.replace(/\s/g, '')}`} className="min-h-11 px-4 rounded-full border border-line t-sm font-bold inline-flex items-center gap-2 hover:border-primary">
            <Phone className="w-4 h-4" aria-hidden />{t('callOffice')}
          </a>
        )}
      </div>
    </li>
  )
}

/** Decorative street-map doodle with a pin (no real map, no API key). */
function MapDoodle() {
  return (
    <svg viewBox="0 0 64 64" className="w-12 h-12 shrink-0 rounded-[var(--radius-md)] bg-primary-soft" aria-hidden>
      <path d="M0 22h64M0 44h64M20 0v64M44 0v64" stroke="#fff" strokeWidth="5" />
      <path d="M0 8l64 50" stroke="#fff" strokeWidth="3" />
      <path d="M32 14c-6 0-10 4.5-10 10 0 7.5 10 18 10 18s10-10.5 10-18c0-5.5-4-10-10-10z" fill="var(--color-danger)" />
      <circle cx="32" cy="24" r="3.6" fill="#fff" />
    </svg>
  )
}

function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null)
  const { t } = useLang()
  useEffect(() => { ref.current?.showModal() }, [])
  return (
    <dialog ref={ref} onClose={onClose} aria-label={title}
      className="mt-auto mb-0 lg:m-auto w-full max-w-[560px] max-h-[90dvh] rounded-t-[var(--radius-lg)] lg:rounded-[var(--radius-lg)] bg-surface p-4 mx-auto">
      <div className="flex items-start justify-between gap-2 mb-3">
        <h2 className="t-xl font-bold">{title}</h2>
        <button type="button" onClick={() => ref.current?.close()} className="min-h-11 px-3 rounded-full border border-line t-sm">{t('close')}</button>
      </div>
      {children}
    </dialog>
  )
}

/** Downscale before upload: phone photos are 4-12 MB, the check needs far less. */
export async function shrink(file: File): Promise<Blob> {
  const bmp = await createImageBitmap(file)
  const scale = Math.min(1, 1600 / Math.max(bmp.width, bmp.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(bmp.width * scale)
  canvas.height = Math.round(bmp.height * scale)
  canvas.getContext('2d')!.drawImage(bmp, 0, 0, canvas.width, canvas.height)
  return new Promise((resolve, reject) => canvas.toBlob(b => (b ? resolve(b) : reject(new Error('encode'))), 'image/jpeg', 0.85))
}

function SnapSheet({ token, item, onClose, onChange }: { token: string; item: Item; onClose: () => void; onChange: (c: Case) => void }) {
  const { t, pick } = useLang()
  const [preview, setPreview] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState<{ status: Status; name: string | null } | null>(null)
  const [error, setError] = useState('')

  const onFile = async (file: File | undefined) => {
    if (!file) return
    setPreview(URL.createObjectURL(file))
    setBusy(true); setResult(null); setError('')
    try {
      const res = await api.checkItem(token, item.key, await shrink(file))
      setResult({ status: res.status, name: res.holder_name })
      onChange(res.case)
    } catch (e) {
      setError(e instanceof ApiError && e.code === 'offline' ? t('offline') : t('aiError'))
    } finally {
      setBusy(false)
    }
  }

  const message: Record<Status, [string, 'success' | 'warn' | 'danger']> = {
    have: [t('resHave'), 'success'], expired_ok: [t('resExpiredOk'), 'success'], expired: [t('resExpired'), 'warn'],
    wrong_type: [t('resWrong'), 'danger'], unclear: [t('resUnclear'), 'warn'], missing: ['', 'warn'], unchecked: ['', 'warn'],
  }

  return (
    <Sheet title={`${pick(item, 'name')}`} onClose={onClose}>
      <div className="flex flex-col gap-3">
        <p className="t-base">{t('snapGuide')}</p>
        <div className="flex gap-3 items-center">
          <div className="w-32 bg-sunk rounded-[var(--radius-md)] p-2"><SampleDrawing kind={item.sample} className="w-full" /></div>
          {preview && <img src={preview} alt="" className="w-32 h-24 object-cover rounded-[var(--radius-md)] border border-line" />}
        </div>
        <p className="t-sm text-muted">{t('sampleLike')}</p>
        <div aria-live="polite">
          {busy && <StatusBadge status="unchecked" checking />}
          {result && (
            <Notice tone={message[result.status][1]}>
              {message[result.status][0]}
              {result.name && <> {t('name')}: <bdi>{result.name}</bdi></>}
            </Notice>
          )}
          {error && <Notice tone="danger">{error}</Notice>}
        </div>
        <div className="flex flex-wrap gap-2">
          <label className="min-h-14 px-4 rounded-full bg-primary text-white t-base font-bold inline-flex items-center gap-2 cursor-pointer">
            <Camera className="w-5 h-5" aria-hidden />{result ? t('retake') : t('takePhoto')}
            <input type="file" accept="image/*" capture="environment" className="sr-only" onChange={e => onFile(e.target.files?.[0])} />
          </label>
          <label className="min-h-14 px-4 rounded-full border border-line t-base font-bold inline-flex items-center gap-2 cursor-pointer">
            <ImageUp className="w-5 h-5" aria-hidden />{t('fromGallery')}
            <input type="file" accept="image/*" className="sr-only" onChange={e => onFile(e.target.files?.[0])} />
          </label>
          {result && READY.includes(result.status) && (
            <button type="button" onClick={onClose} className="min-h-14 px-4 rounded-full border border-success text-success t-base font-bold">{t('done')}</button>
          )}
        </div>
        <p className="t-sm text-muted">{t('photoPrivacy')}</p>
      </div>
    </Sheet>
  )
}

function MissingSheet({ item, onClose }: { item: Item; onClose: () => void }) {
  const { t, pick, lang } = useLang()
  const [service, setService] = useState<ServiceBrief | null | undefined>(undefined)
  useEffect(() => {
    allServices().then(list => setService(list.find(s => s.id === item.get_service) ?? null)).catch(() => setService(null))
  }, [item.get_service])

  return (
    <Sheet title={`${t('howToGet')} ${pick(item, 'name')}`} onClose={onClose}>
      {service === undefined && <StatusBadge status="unchecked" checking />}
      {service === null && <Notice tone="warn">{t('confirmOffice')}</Notice>}
      {service && (
        <div className="flex flex-col gap-3">
          <p className="t-base font-bold">{t('getFirst')}: {pick(service, 'name')}</p>
          <p className="t-base">{pick(service, 'summary')}</p>
          <ol className="list-decimal ps-6 t-base flex flex-col gap-1">
            {(lang === 'ur' ? service.steps_ur : service.steps_en).map(s => <li key={s}>{s}</li>)}
          </ol>
          {!service.verified && <Notice tone="warn">{t('confirmOffice')}</Notice>}
          <OfficeCard serviceId={service.id} />
          <SourceLine sources={service.sources} lastVerified={service.last_verified} />
        </div>
      )}
    </Sheet>
  )
}

function ActionButton({ children, icon, onClick, href, primary }: { children: React.ReactNode; icon: React.ReactNode; onClick?: () => void; href?: string; primary?: boolean }) {
  const cls = `min-h-12 px-4 rounded-full t-base font-bold inline-flex items-center gap-2 ${primary ? 'bg-primary text-white hover:bg-night' : 'border border-line bg-surface hover:border-primary'}`
  return href
    ? <a href={href} target="_blank" rel="noreferrer" className={cls}>{icon}{children}</a>
    : <button type="button" onClick={onClick} className={cls}>{icon}{children}</button>
}
