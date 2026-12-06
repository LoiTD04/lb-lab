import { useSearchParams } from 'react-router-dom'
import { PageHeader } from '../../components/ui'
import { FastPanel } from './FastPanel'
import { VisualPanel } from './VisualPanel'

const TABS = [
  ['fast', 'So sánh nhanh'],
  ['visual', 'So sánh trực quan'],
] as const
type Tab = (typeof TABS)[number][0]

export function ComparisonPage() {
  const [params, setParams] = useSearchParams()
  const tab: Tab = TABS.some(([k]) => k === params.get('tab')) ? (params.get('tab') as Tab) : 'fast'
  return (
    <div>
      <PageHeader
        title="So sánh"
        subtitle={
          tab === 'fast'
            ? 'Fast Comparison: tối đa 6 arm chạy batch trên cùng đoạn trace, kèm đối chiếu kernel gốc và số paper'
            : 'Visual Comparison: chia đôi màn hình, hai thuật toán xử lý cùng chuỗi request theo thời gian thực'
        }
      />
      <div className="flex gap-1 border-b border-line bg-panel px-8">
        {TABS.map(([key, label]) => (
          <button
            key={key}
            onClick={() => setParams({ tab: key })}
            className={`border-b-2 px-3 py-2.5 text-sm ${tab === key ? 'border-brand font-medium text-brand' : 'border-transparent text-muted hover:text-ink'}`}
          >
            {label}
          </button>
        ))}
      </div>
      <div className="p-6">{tab === 'fast' ? <FastPanel /> : <VisualPanel />}</div>
    </div>
  )
}
