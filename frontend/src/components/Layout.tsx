import { NavLink, Outlet } from 'react-router-dom'
import { vi } from '../i18n/vi'

const NAV = [
  { to: '/', label: vi.nav.dashboard, index: '01' },
  { to: '/simulation', label: vi.nav.simulation, index: '02' },
  { to: '/comparison', label: vi.nav.comparison, index: '03' },
  { to: '/benchmark', label: vi.nav.benchmark, index: '04' },
  { to: '/history', label: vi.nav.history, index: '05' },
]

export function Layout() {
  return (
    <div className="flex h-full">
      <aside className="flex w-60 shrink-0 flex-col border-r border-line bg-panel">
        <div className="border-b border-line px-5 py-5">
          <div className="text-[15px] font-semibold leading-tight">{vi.appName}</div>
          <div className="mt-1 text-xs text-muted">{vi.appSub}</div>
        </div>
        <nav className="flex flex-1 flex-col gap-1 p-3" aria-label="Điều hướng chính">
          {NAV.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.to === '/'}
              className={({ isActive }) =>
                `flex items-center gap-3 rounded-lg px-3 py-2 text-sm transition-colors ${
                  isActive ? 'bg-brand/10 font-medium text-brand' : 'text-ink hover:bg-canvas'
                }`
              }
            >
              <span className="w-5 text-xs tabular-nums text-muted">{item.index}</span>
              {item.label}
            </NavLink>
          ))}
        </nav>
      </aside>
      <main className="flex-1 overflow-auto">
        <Outlet />
      </main>
    </div>
  )
}
