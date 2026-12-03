import { useRef } from 'react'
import { useLang } from '../i18n'

// Simple line drawings, always stamped SAMPLE / نمونہ. Never realistic IDs (PLAN.md risks).
const INK = '#56605A'
const SOFT = '#E4DCCF'

function Card() {
  return (
    <g>
      <rect x="10" y="18" width="140" height="88" rx="8" fill="#fff" stroke={INK} strokeWidth="2" />
      <rect x="10" y="18" width="140" height="16" rx="8" fill="#E3EFEA" />
      <rect x="20" y="44" width="34" height="42" rx="4" fill={SOFT} />
      <circle cx="37" cy="58" r="8" fill="#fff" />
      <path d="M25 84c2-10 22-10 24 0" fill="#fff" />
      {[46, 58, 70, 82].map(y => <rect key={y} x="64" y={y} width={y === 82 ? 50 : 74} height="5" rx="2.5" fill={SOFT} />)}
      <rect x="120" y="84" width="22" height="16" rx="2" fill={SOFT} />
    </g>
  )
}

function Booklet() {
  return (
    <g>
      <rect x="45" y="8" width="70" height="104" rx="6" fill="#E3EFEA" stroke={INK} strokeWidth="2" />
      <circle cx="80" cy="50" r="16" fill="none" stroke={INK} strokeWidth="2" />
      <path d="M72 50a8 8 0 1 0 10-8 6 6 0 1 1-10 8z" fill={INK} opacity=".5" />
      <rect x="58" y="80" width="44" height="5" rx="2.5" fill={INK} opacity=".4" />
      <rect x="64" y="92" width="32" height="5" rx="2.5" fill={INK} opacity=".4" />
    </g>
  )
}

function Paper({ header = true, table = false }: { header?: boolean; table?: boolean }) {
  return (
    <g>
      <rect x="35" y="6" width="90" height="108" rx="4" fill="#fff" stroke={INK} strokeWidth="2" />
      {header && <circle cx="80" cy="22" r="8" fill={SOFT} />}
      <rect x="50" y="36" width="60" height="5" rx="2.5" fill={INK} opacity=".35" />
      {table
        ? [52, 64, 76, 88].map(y => <g key={y}><rect x="45" y={y} width="40" height="6" fill={SOFT} /><rect x="90" y={y} width="25" height="6" fill={SOFT} /></g>)
        : [52, 62, 72, 82, 92].map(y => <rect key={y} x="45" y={y} width={y === 92 ? 40 : 70} height="5" rx="2.5" fill={SOFT} />)}
      <path d="M95 104c6-6 10 4 16-2" fill="none" stroke={INK} strokeWidth="1.5" />
    </g>
  )
}

function Photo() {
  return (
    <g>
      <rect x="50" y="14" width="60" height="80" rx="4" fill="#fff" stroke={INK} strokeWidth="2" />
      <circle cx="80" cy="44" r="14" fill={SOFT} />
      <path d="M58 94c4-22 40-22 44 0" fill={SOFT} />
    </g>
  )
}

const DRAWINGS: Record<string, () => React.JSX.Element> = {
  cnic: Card,
  passport: Booklet,
  crc: () => <Paper table />,
  birth_certificate: () => <Paper />,
  certificate: () => <Paper />,
  letter: () => <Paper header={false} />,
  fee_receipt: () => <Paper table header={false} />,
  utility_bill: () => <Paper table />,
  photo: Photo,
}

export function SampleDrawing({ kind, className = '' }: { kind: string; className?: string }) {
  const { lang } = useLang()
  const Drawing = DRAWINGS[kind] ?? DRAWINGS.letter
  return (
    <svg viewBox="0 0 160 120" className={className} role="img" aria-label={lang === 'ur' ? 'نمونہ' : 'Sample'}>
      <Drawing />
      <g transform="rotate(-18 80 60)">
        <rect x="28" y="48" width="104" height="26" rx="4" fill="#E8A317" opacity=".92" />
        <text x="80" y="66" textAnchor="middle" fontSize="15" fontWeight="700" fill="#1C2420" fontFamily="Atkinson Hyperlegible, sans-serif">
          SAMPLE · نمونہ
        </text>
      </g>
    </svg>
  )
}

/** Thumbnail in a sunk frame; tap to enlarge (DESIGN.md SampleImage). */
export function SampleImage({ kind, label }: { kind: string; label: string }) {
  const ref = useRef<HTMLDialogElement>(null)
  const { t } = useLang()
  return (
    <>
      <button
        type="button"
        onClick={() => ref.current?.showModal()}
        className="shrink-0 w-20 h-16 rounded-[var(--radius-sm)] bg-sunk border border-line p-1 cursor-zoom-in"
        aria-label={`${t('sampleLike')}: ${label}`}
      >
        <SampleDrawing kind={kind} className="w-full h-full" />
      </button>
      <dialog ref={ref} className="m-auto rounded-[var(--radius-lg)] p-4 bg-surface max-w-md w-[92vw]" onClick={e => e.target === ref.current && ref.current?.close()}>
        <p className="t-lg font-bold mb-2">{label}</p>
        <div className="bg-sunk rounded-[var(--radius-md)] p-4">
          <SampleDrawing kind={kind} className="w-full" />
        </div>
        <p className="t-sm text-muted mt-2">{t('sampleLike')}</p>
        <button type="button" onClick={() => ref.current?.close()} className="mt-3 min-h-11 px-4 rounded-full bg-primary text-white t-base font-bold">
          {t('close')}
        </button>
      </dialog>
    </>
  )
}
