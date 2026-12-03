import { Camera, Copy, ImageUp, MapPin, MessageCircle, Navigation, Volume2 } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { api, ApiError, type Case, type Item, type ServiceBrief, type Status } from '../api'
import { speak } from '../audio'
import { formatRs, useLang } from '../i18n'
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

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-2">
        {!compact && <h1 className="t-2xl font-bold">{t('yourChecklist')}</h1>}
        <p className="t-lg text-muted">{title}</p>
        <div className="flex flex-wrap items-center gap-2">
          <span className="rounded-full bg-primary-soft text-primary px-3 t-sm font-bold">
            {checked === 0
              ? <><span className="num">{required.length}</span> {t('papers')} · {t('notCheckedYet')}</>
              : <><span className="num">{ready}</span> {t('ready')}{missing > 0 && <> · <span className="num">{missing}</span> {t('toGetFirst')}</>}</>}
          </span>
          <FactCheckBadge fact={value.fact_check} lastVerified={value.services.every(s => s.verified) ? value.services[0]?.last_verified : null} />
        </div>
        {required.length > 0 && ready === required.length && <Notice tone="success">{t('allReady')}</Notice>}
      </div>

      {value.services.map(s => (
        <div key={s.id} className="flex flex-col gap-2">
          {value.services.length > 1 && <h2 className="t-xl font-bold">{pick(s, 'name')}</h2>}
          <ul className="flex flex-col gap-2">
            {value.items.filter(i => i.service_id === s.id).map(item => (
              <ChecklistItem key={item.key} item={item}
                onSnap={() => setSnapItem(item)} onMissing={() => markMissing(item)} onHowTo={() => setMissingItem(item)} />
            ))}
          </ul>
          <FeeCard caseValue={value} serviceId={s.id} />
          {!compact && (
            <Card>
              <h3 className="t-lg font-bold mb-1">{t('steps')}</h3>
              <ol className="list-decimal ps-6 t-base flex flex-col gap-1">
                {(lang === 'ur' ? s.steps_ur : s.steps_en).map(step => <li key={step}>{step}</li>)}
              </ol>
            </Card>
          )}
          <OfficeCard serviceId={s.id} />
          <SourceLine sources={s.sources} lastVerified={s.last_verified} />
        </div>
      ))}

      {!compact && (
        <div className="flex flex-col gap-2">
          <div className="flex flex-wrap gap-2">
            <ActionButton onClick={() => speak(summaryText(), lang)} icon={<Volume2 className="w-5 h-5" aria-hidden />}>{t('listen')}</ActionButton>
            <ActionButton href={`https://wa.me/?text=${encodeURIComponent(`${summaryText()}\n${link}`)}`} icon={<MessageCircle className="w-5 h-5" aria-hidden />}>{t('sendWhatsApp')}</ActionButton>
            <ActionButton onClick={async () => { await navigator.clipboard.writeText(link); setCopied(true) }} icon={<Copy className="w-5 h-5" aria-hidden />}>
              {copied ? t('copied') : t('copyLink')}
            </ActionButton>
          </div>
          <p className="t-sm text-muted">{t('showAtCounter')}</p>
        </div>
      )}

      {snapItem && <SnapSheet token={value.token} item={snapItem} onClose={() => setSnapItem(null)} onChange={onChange} />}
      {missingItem && <MissingSheet item={missingItem} onClose={() => setMissingItem(null)} />}
    </div>
  )
}

function ChecklistItem({ item, onSnap, onMissing, onHowTo }: { item: Item; onSnap: () => void; onMissing: () => void; onHowTo: () => void }) {
  const { t, pick } = useLang()
  const bad = item.status === 'missing' || item.status === 'wrong_type' || item.status === 'expired'
  return (
    <li className="fade-up bg-surface border border-line rounded-[var(--radius-md)] p-3 flex gap-3">
      <SampleImage kind={item.sample} label={pick(item, 'name')} />
      <div className="flex-1 min-w-0 flex flex-col gap-1">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <p className="t-lg font-bold">{pick(item, 'name')}</p>
          <StatusBadge status={item.status} />
        </div>
        <p className="t-sm text-muted">{item.optional && <>{t('optional')} · </>}{pick(item, 'why')}</p>
        <div className="flex flex-wrap gap-2 mt-1">
          {!READY.includes(item.status) && (
            <button type="button" onClick={onSnap} className="min-h-14 px-4 rounded-full bg-primary text-white t-base font-bold inline-flex items-center gap-2">
              <Camera className="w-5 h-5" aria-hidden />{t('checkPhoto')}
            </button>
          )}
          {item.status === 'unchecked' && (
            <button type="button" onClick={onMissing} className="min-h-14 px-4 rounded-full border border-line t-base font-bold">{t('dontHave')}</button>
          )}
          {bad && item.get_service && (
            <button type="button" onClick={onHowTo} className="min-h-14 px-4 rounded-full border border-danger text-danger t-base font-bold">{t('howToGet')}</button>
          )}
        </div>
      </div>
    </li>
  )
}

function FeeCard({ caseValue, serviceId }: { caseValue: Case; serviceId: string }) {
  const { t, pick } = useLang()
  const fee = caseValue.fees.find(f => f.service_id === serviceId)
  if (!fee) return null
  const row = fee.rows[0]
  return (
    <Card className="flex items-center justify-between gap-3">
      <div>
        <p className="t-sm text-muted">{t('fee')} {row && <>({t((row.speed as 'normal' | 'urgent' | 'executive') ?? 'normal')}{fee.rows.length === 1 && row.variant ? ` · ${row.variant}` : ''})</>}</p>
        {row
          ? <p className="t-2xl font-bold num">{row.amount === 0 ? t('free0') : formatRs(row.amount)}</p>
          : <p className="t-lg font-bold">{pick(fee, 'note') || t('feeVaries')}</p>}
        {row && row.days > 0 && <p className="t-sm text-muted"><span className="num">{row.days}</span> {t('days')}</p>}
      </div>
      <p className="t-sm text-muted text-end">{t('payAtOffice')}</p>
    </Card>
  )
}

function OfficeCard({ serviceId }: { serviceId: string }) {
  const { t, lang } = useLang()
  const [url, setUrl] = useState<string | null>(null)
  const [denied, setDenied] = useState(false)

  const byLocation = () => {
    if (!('geolocation' in navigator)) return setDenied(true)
    navigator.geolocation.getCurrentPosition(
      async p => setUrl((await api.office(serviceId, { lat: p.coords.latitude, lng: p.coords.longitude })).maps_url),
      () => setDenied(true),
      { timeout: 10000 },
    )
  }
  const byCity = async (city: string) => setUrl((await api.office(serviceId, null, city)).maps_url)

  return (
    <Card className="flex flex-col gap-2">
      <p className="t-lg font-bold inline-flex items-center gap-2"><MapPin className="w-5 h-5 text-primary" aria-hidden />{t('nearestOffice')}</p>
      {url ? (
        <a href={url} target="_blank" rel="noreferrer" className="self-start min-h-11 px-4 rounded-full bg-primary text-white t-base font-bold inline-flex items-center gap-2">
          <Navigation className="w-5 h-5" aria-hidden />{t('directions')}
        </a>
      ) : denied ? (
        <div className="flex flex-col gap-2">
          <p className="t-sm text-muted">{t('pickCity')}</p>
          <div className="flex flex-wrap gap-2">
            {CITIES.map(([ur, en]) => (
              <button key={en} type="button" onClick={() => byCity(en)} className="min-h-11 px-4 rounded-full border border-line t-base">{lang === 'ur' ? ur : en}</button>
            ))}
          </div>
        </div>
      ) : (
        <div className="flex flex-col gap-2">
          <p className="t-sm text-muted">{t('allowLocation')}</p>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={byLocation} className="min-h-11 px-4 rounded-full bg-primary text-white t-base font-bold">{t('useLocation')}</button>
            <button type="button" onClick={() => setDenied(true)} className="min-h-11 px-4 rounded-full border border-line t-base">{t('pickCity')}</button>
          </div>
        </div>
      )}
    </Card>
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
async function shrink(file: File): Promise<Blob> {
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

function ActionButton({ children, icon, onClick, href }: { children: React.ReactNode; icon: React.ReactNode; onClick?: () => void; href?: string }) {
  const cls = 'min-h-11 px-4 rounded-full border border-line bg-surface t-base font-bold inline-flex items-center gap-2'
  return href
    ? <a href={href} target="_blank" rel="noreferrer" className={cls}>{icon}{children}</a>
    : <button type="button" onClick={onClick} className={cls}>{icon}{children}</button>
}
