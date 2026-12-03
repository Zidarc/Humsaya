import { useState, type FormEvent } from 'react'
import { api, ApiError, type AdminSummary } from '../api'
import { Card, Notice } from '../components/ui'

// English only (spec S6). Password kept in sessionStorage so a refresh doesn't log out.
export default function AdminPage() {
  const [password, setPassword] = useState(() => sessionStorage.getItem('admin') ?? '')
  const [data, setData] = useState<AdminSummary | null>(null)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  const load = async (e?: FormEvent) => {
    e?.preventDefault()
    setLoading(true); setError('')
    try {
      setData(await api.admin(password))
      sessionStorage.setItem('admin', password)
    } catch (err) {
      setError(err instanceof ApiError && err.code === 'wrong_password' ? 'Wrong password.' : 'Could not load. Try again.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div lang="en" dir="ltr" className="min-h-dvh max-w-[1200px] mx-auto px-4 lg:px-8 py-6 flex flex-col gap-4 font-[family-name:var(--font-latin)]">
      <header className="flex items-center gap-2">
        <img src="/favicon.svg" alt="" className="w-8 h-8" />
        <h1 className="t-2xl font-bold">Humsaya admin</h1>
      </header>
      {!data && (
        <form onSubmit={load} className="flex flex-wrap gap-2 items-end">
          <label className="flex flex-col gap-1">
            <span className="t-sm font-bold">Password</span>
            <input type="password" value={password} onChange={e => setPassword(e.target.value)} className="min-h-12 px-4 rounded-[var(--radius-sm)] border border-line bg-surface t-base" />
          </label>
          <button type="submit" disabled={loading} className="min-h-12 px-5 rounded-full bg-primary text-white t-base font-bold">{loading ? 'Loading…' : 'Open'}</button>
        </form>
      )}
      {error && <Notice tone="danger">{error}</Notice>}
      {data && (
        <>
          <div className="grid gap-3 sm:grid-cols-3">
            <Card><p className="t-sm text-muted">Conversations today</p><p className="t-3xl font-bold num">{data.today}</p><p className="t-sm text-muted">{data.total} in total</p></Card>
            <Card>
              <p className="t-sm text-muted">Top tasks</p>
              {data.top_services.length ? (
                <ol className="t-base list-decimal ps-5">{data.top_services.map(s => <li key={s.id}>{s.name} <span className="num text-muted">({s.count})</span></li>)}</ol>
              ) : <p className="t-base">None yet</p>}
            </Card>
            <Card><p className="t-sm text-muted">Fact-checker flags</p><p className="t-3xl font-bold num text-warn">{data.flags}</p><p className="t-sm text-muted">replies marked "confirm at the office"</p></Card>
          </div>
          <div className="flex justify-between items-center">
            <h2 className="t-xl font-bold">Recent conversations</h2>
            <button type="button" onClick={() => load()} className="min-h-11 px-4 rounded-full border border-line t-base">Refresh</button>
          </div>
          {data.conversations.length === 0 ? <p className="t-base text-muted">No conversations yet.</p> : (
            <div className="overflow-x-auto">
              <table className="w-full t-sm border-collapse">
                <thead><tr className="text-start border-b border-line">
                  {['Time', 'Channel', 'Question (masked)', 'Reply', 'Tasks', 'Tools', 'Fact-check'].map(h => <th key={h} className="text-start p-2">{h}</th>)}
                </tr></thead>
                <tbody>
                  {data.conversations.map(c => (
                    <tr key={c.id} className="border-b border-line align-top">
                      <td className="p-2 num whitespace-nowrap">{new Date(c.at).toLocaleString()}</td>
                      <td className="p-2">{c.voice ? 'web · voice' : 'web · text'} · {c.lang}</td>
                      <td className="p-2" dir="auto">{c.question}</td>
                      <td className="p-2" dir="auto">{c.reply}</td>
                      <td className="p-2">{c.services.join(', ')}</td>
                      <td className="p-2">{c.tools.join(' → ')}</td>
                      <td className={`p-2 font-bold ${c.fact_check === 'confirm' ? 'text-warn' : 'text-success'}`} title={c.issues.join('\n')}>
                        {c.fact_check}{c.issues.length > 0 && ` (${c.issues.length})`}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
    </div>
  )
}
