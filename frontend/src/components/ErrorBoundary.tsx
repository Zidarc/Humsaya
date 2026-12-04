import { Component, type ReactNode } from 'react'
import { RotateCw } from 'lucide-react'
import { useLang } from '../i18n'

/** If a page crashes while drawing, show a friendly message with Reload instead of a blank screen. */
export class ErrorBoundary extends Component<{ children: ReactNode }, { crashed: boolean }> {
  state = { crashed: false }
  static getDerivedStateFromError() { return { crashed: true } }
  componentDidCatch(error: unknown) { console.error('Page crashed', error) }
  render() { return this.state.crashed ? <Crashed /> : this.props.children }
}

function Crashed() {
  const { t } = useLang()
  return (
    <main role="alert" className="min-h-dvh grid place-items-center p-6">
      <div className="max-w-[460px] text-center flex flex-col items-center gap-3 rounded-[var(--radius-lg)] bg-surface border border-line shadow-[var(--shadow-card)] p-8">
        <h1 className="t-2xl font-bold">{t('crashTitle')}</h1>
        <p className="t-base text-muted">{t('crashBody')}</p>
        <button type="button" onClick={() => location.reload()} className="min-h-12 px-5 rounded-full bg-primary text-white t-base font-bold inline-flex items-center gap-2">
          <RotateCw className="w-5 h-5" aria-hidden />{t('reload')}
        </button>
      </div>
    </main>
  )
}
