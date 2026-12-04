import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'
import { ErrorBoundary } from './components/ErrorBoundary'
import { OfflineBanner } from './components/ui'
import { LangProvider } from './i18n'
import './index.css'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <LangProvider>
      <ErrorBoundary>
        <OfflineBanner />
        <App />
      </ErrorBoundary>
    </LangProvider>
  </StrictMode>,
)
