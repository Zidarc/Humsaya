import type { Lang } from './i18n'

export type Status = 'unchecked' | 'have' | 'expired_ok' | 'expired' | 'wrong_type' | 'unclear' | 'missing'
export type Source = { title: string; url: string }

export type Item = {
  key: string
  service_id: string
  doc_id: string
  name_en: string
  name_ur: string
  why_en: string
  why_ur: string
  doc_type: string
  sample: string
  expiry_ok: boolean
  optional: boolean
  get_service: string | null
  status: Status
}

export type FeeRow = { variant: string; speed: string; amount: number; days: number }
export type FactCheck = { status: 'verified' | 'confirm' | 'none' | 'checking'; issues: string[] }

export type CaseService = {
  id: string
  name_en: string
  name_ur: string
  agency: string
  steps_en: string[]
  steps_ur: string[]
  sources: Source[]
  verified: boolean
  last_verified: string | null
}

export type Case = {
  token: string
  lang: Lang
  speed: string
  services: CaseService[]
  items: Item[]
  fees: { service_id: string; speed: string; rows: FeeRow[]; note_en: string | null; note_ur: string | null }[]
  fact_check: FactCheck
}

export type ServiceBrief = CaseService & {
  summary_en: string
  summary_ur: string
  fee_note_en: string | null
  fee_note_ur: string | null
}

export type Place = {
  name: string; address: string; open_now: boolean | null; hours: string[]
  maps_url: string | null; phone: string | null; rating: number | null; km: number | null
}

export type ToolCall = { tool: string; ok: boolean; label_en: string; label_ur: string }

export type Details = {
  services: (ServiceBrief & { agency: string; documents: { name_en: string; name_ur: string; optional: boolean }[]; fees: FeeRow[] })[]
  web: string[]
}

export type AskResult = {
  reply: string
  transcript: string | null
  trace: ToolCall[]
  case: Case | null
  fact_check: FactCheck
  web_sources: Source[]
  details: Details
}

export type Msg = { role: 'user' | 'agent'; text: string }

export class ApiError extends Error {
  code: string
  constructor(code: string, status: number) {
    super(`${code} (${status})`)
    this.code = code
  }
}

async function call<T>(path: string, init?: RequestInit): Promise<T> {
  let res: Response
  try {
    res = await fetch(path, init)
  } catch {
    throw new ApiError('offline', 0)
  }
  if (!res.ok) {
    const body = await res.json().catch(() => ({}))
    throw new ApiError(body.error ?? body.detail?.error ?? 'server_error', res.status)
  }
  return res.json() as Promise<T>
}

const json = (body: unknown): RequestInit => ({
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(body),
})

export const api = {
  ask: (body: { messages: Msg[]; lang: Lang; audio_base64?: string; location?: { lat: number; lng: number } | null }) =>
    call<AskResult>('/api/ask', json(body)),
  getCase: (token: string) => call<Case>(`/api/case/${encodeURIComponent(token)}`),
  setItemStatus: (token: string, key: string, status: 'missing' | 'unchecked') =>
    call<Case>(`/api/case/${encodeURIComponent(token)}/items/${encodeURIComponent(key)}`, json({ status })),
  checkItem: (token: string, key: string, image: Blob) => {
    const form = new FormData()
    form.append('image', image, 'photo.jpg')
    return call<{ status: Status; doc_type: string; holder_name: string | null; expiry_date: string | null; case: Case }>(
      `/api/case/${encodeURIComponent(token)}/items/${encodeURIComponent(key)}/check`,
      { method: 'POST', body: form },
    )
  },
  photo: (image: Blob, token?: string) => {
    const form = new FormData()
    form.append('image', image, 'photo.jpg')
    if (token) form.append('token', token)
    return call<{ status: Status; doc_type: string; holder_name: string | null; expiry_date: string | null; item_key: string | null; case: Case | null }>(
      '/api/photo', { method: 'POST', body: form })
  },
  services: () => call<ServiceBrief[]>('/api/services'),
  office: (serviceId: string, loc: { lat: number; lng: number } | null, city = '', lang: Lang = 'ur') => {
    const q = new URLSearchParams({ service_id: serviceId, city, lang })
    if (loc) { q.set('lat', String(loc.lat)); q.set('lng', String(loc.lng)) }
    return call<{ maps_url: string; query: string; places: Place[] }>(`/api/office?${q}`)
  },
  sources: () => call<{ source: string; retrieved: string; sites: { name: string; domain: string; url: string; category: string }[] }>('/api/sources'),
  admin: (password: string) => call<AdminSummary>('/api/admin/summary', { headers: { 'X-Admin-Password': password } }),
}

export type AdminSummary = {
  today: number
  total: number
  flags: number
  top_services: { id: string; name: string; count: number }[]
  conversations: {
    id: string; at: string; lang: string; voice: boolean; question: string; reply: string
    services: string[]; tools: string[]; fact_check: string; issues: string[]; case_token: string | null
  }[]
}
