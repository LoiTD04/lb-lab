import { NavLink, Outlet } from 'react-router-dom'
import { SimulationProvider } from '../pages/simulation/SimulationPage'
import { vi } from '../i18n/vi'

const NAV = [
  { to: '/', label: vi.nav.dashboard },
  { to: '/simulation', label: vi.nav.simulation },
  { to: '/comparison', label: vi.nav.comparison },
  { to: '/benchmark', label: vi.nav.benchmark },
  { to: '/history', label: vi.nav.history },
]

export function Layout() {
  return (
    <div className="lab-shell">
      <aside className="lab-sidebar">
        <div className="lab-brand">
          <div>{vi.appName}</div>
        </div>
        <nav className="lab-nav" aria-label="Điều hướng chính">
          {NAV.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.to === '/'}
              className="lab-nav-link"
            >
              {item.label}
            </NavLink>
          ))}
        </nav>
      </aside>
      <main className="min-w-0 pb-6">
        <SimulationProvider><Outlet /></SimulationProvider>
      </main>
    </div>
  )
}
