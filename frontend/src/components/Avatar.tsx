// Humsaya's face: a small house with eyes ("the neighbour"). Inspired by open-bot-avatar
// (one shape + eyes, states). Pure SVG + CSS, no library. Motion is off under reduced-motion.
export type Mood = 'idle' | 'listening' | 'thinking' | 'speaking' | 'happy'

export function Avatar({ mood = 'idle', size = 96, onDark = false, className = '' }: {
  mood?: Mood; size?: number; onDark?: boolean; className?: string
}) {
  const body = onDark ? 'var(--color-accent-bright)' : 'var(--color-primary)'
  const roof = onDark ? 'var(--color-accent)' : 'var(--color-night)'
  const face = onDark ? 'var(--color-ink)' : 'var(--color-bg)'
  const eyeR = mood === 'listening' ? 7.5 : 6
  // pupils look up and to the side while thinking
  const look = mood === 'thinking' ? { x: 2.5, y: -3 } : { x: 0, y: 0 }
  return (
    <svg viewBox="0 0 100 100" width={size} height={size} aria-hidden className={`avatar avatar-${mood} ${className}`}>
      {/* listening: sound arcs */}
      {mood === 'listening' && (
        <g className="av-arcs" fill="none" stroke="var(--color-accent)" strokeWidth="4" strokeLinecap="round">
          <path d="M6 44a20 20 0 0 0 0 26" /><path d="M94 44a20 20 0 0 1 0 26" />
        </g>
      )}
      {/* thinking: three dots */}
      {mood === 'thinking' && (
        <g className="av-dots" fill="var(--color-accent)">
          <circle cx="66" cy="10" r="4" /><circle cx="78" cy="6" r="4" /><circle cx="90" cy="10" r="4" />
        </g>
      )}
      <g className="av-body">
        <path d="M50 8 12 38h76z" fill={roof} strokeLinejoin="round" stroke={roof} strokeWidth="6" />
        <rect x="16" y="34" width="68" height="58" rx="18" fill={body} />
        <g className="av-eyes">
          <ellipse cx="38" cy="58" rx={eyeR} ry={eyeR + 1.5} fill={face} />
          <ellipse cx="62" cy="58" rx={eyeR} ry={eyeR + 1.5} fill={face} />
          <circle cx={38 + look.x} cy={59 + look.y} r="2.8" fill={onDark ? 'var(--color-accent-bright)' : 'var(--color-primary)'} />
          <circle cx={62 + look.x} cy={59 + look.y} r="2.8" fill={onDark ? 'var(--color-accent-bright)' : 'var(--color-primary)'} />
        </g>
        {mood === 'speaking'
          ? <ellipse className="av-mouth-talk" cx="50" cy="77" rx="7" ry="4.5" fill={face} />
          : <path d={mood === 'happy' ? 'M38 73q12 12 24 0' : 'M41 75q9 6 18 0'} fill="none" stroke={face} strokeWidth="3.5" strokeLinecap="round" />}
      </g>
    </svg>
  )
}
