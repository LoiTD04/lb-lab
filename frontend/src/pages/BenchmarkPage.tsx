import { useSearchParams } from 'react-router-dom'
import { ModeBadge, PageHeader } from '../components/ui'
import { ExplorerPanel } from './benchmark/ExplorerPanel'
import { ResourcesPanel } from './benchmark/ResourcesPanel'
import { VerifiedPanel } from './benchmark/VerifiedPanel'

const TABS = [
  ['results', 'Benchmark Explorer'],
  ['verified', 'Verified Simulation'],
  ['resources', 'Tài nguyên thực nghiệm'],
] as const
type Tab = (typeof TABS)[number][0]

export function BenchmarkPage() {
  const [params, setParams] = useSearchParams()
  const tab: Tab = TABS.some(([k]) => k === params.get('tab')) ? (params.get('tab') as Tab) : 'results'
  const setTab = (t: Tab) => setParams({ tab: t })
  return (
    <div>
      <PageHeader
        title="Thực nghiệm"
        subtitle="Kết quả thực nghiệm của paper, chạy lại có đối chiếu, và tài nguyên thực nghiệm"
        right={<ModeBadge mode={tab === 'verified' ? 'verified' : 'benchmark'} />}
      />
      <div className="flex gap-1 border-b border-line bg-panel px-8">
        {TABS.map(([key, label]) => (
          <button
            key={key}
            onClick={() => setTab(key)}
            className={`border-b-2 px-3 py-2.5 text-sm ${
              tab === key ? 'border-brand font-medium text-brand' : 'border-transparent text-muted hover:text-ink'
            }`}
          >
            {label}
          </button>
        ))}
      </div>
      <div className="p-8">
        {tab === 'results' && <ExplorerPanel />}
        {tab === 'verified' && <VerifiedPanel />}
        {tab === 'resources' && <ResourcesPanel />}
      </div>
    </div>
  )
}
