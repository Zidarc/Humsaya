import AdminPage from './pages/AdminPage'
import CasePage from './pages/CasePage'
import Home from './pages/Home'
import SourcesPage from './pages/SourcesPage'

// Four routes, full page loads between them: no router library needed.
export default function App() {
  const path = location.pathname
  const caseMatch = path.match(/^\/case\/([\w-]+)$/)
  if (caseMatch) return <CasePage token={caseMatch[1]} />
  if (path === '/admin') return <AdminPage />
  if (path === '/sources') return <SourcesPage />
  return <Home />
}
