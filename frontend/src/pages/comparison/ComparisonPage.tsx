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
            ? 'Chạy tối đa sáu cấu hình trên cùng dữ liệu đầu vào.'
            : 'Theo dõi cách hai thuật toán định tuyến cùng một chuỗi yêu cầu.'
        }
      />
      <div className="page-tabs">
        {TABS.map(([key, label]) => (
          <button
            key={key}
            aria-pressed={tab === key}
            onClick={() => setParams({ tab: key })}
          >
            {label}
          </button>
        ))}
      </div>
      <div className="page-body">{tab === 'fast' ? <FastPanel /> : <VisualPanel />}</div>
    </div>
  )
}
