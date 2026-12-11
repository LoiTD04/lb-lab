import { useSearchParams } from 'react-router-dom'
import { ModeBadge, PageHeader } from '../components/ui'
import { ExplorerPanel } from './benchmark/ExplorerPanel'
import { ResourcesPanel } from './benchmark/ResourcesPanel'
import { VerifiedPanel } from './benchmark/VerifiedPanel'

const TABS = [
  ['results', 'Xem kết quả nghiên cứu'],
  ['verified', 'Mô phỏng kiểm chứng'],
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
        subtitle="Tra cứu số liệu bài báo và chạy lại mô phỏng để đối chiếu."
        right={<ModeBadge mode={tab === 'verified' ? 'verified' : 'benchmark'} />}
      />
      <div className="page-tabs">
        {TABS.map(([key, label]) => (
          <button
            key={key}
            aria-pressed={tab === key}
            onClick={() => setTab(key)}
          >
            {label}
          </button>
        ))}
      </div>
      <div className="page-body">
        {tab === 'results' && <ExplorerPanel />}
        {tab === 'verified' && <VerifiedPanel />}
        {tab === 'resources' && <ResourcesPanel />}
      </div>
    </div>
  )
}
