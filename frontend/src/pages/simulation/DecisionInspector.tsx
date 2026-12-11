import { useEffect, useRef } from 'react'
import { Card, TableScroll } from '../../components/ui'
import type { InspectRecord } from '../../services/session'
import { SERVER_COLORS } from './Topology'

const NAMES = ['A', 'B', 'C']
const OBS = { O: 'Oracle (trạng thái thật)', E: 'Estimated (ước lượng từ start/complete và profile)', '-': '—' } as const

const f3 = (v: number) => v.toLocaleString('vi-VN', { maximumFractionDigits: 3 })
const sec = (v: number) => `${v.toLocaleString('vi-VN', { maximumFractionDigits: 3 })} s`
const prob = (v: number) => (v === 0 ? '0' : v < 1e-3 ? v.toExponential(1) : v.toLocaleString('vi-VN', { maximumFractionDigits: 4 }))

/** Giải thích quyết định theo đúng nhánh logic của decide (routing_simulator.py, dòng 91–102). */
export function explain(r: InspectRecord): string {
  const P = NAMES[r.proposed]
  const C = NAMES[r.chosen]
  const rp = r.risk[r.proposed]
  const rc = r.risk[r.chosen]
  const theta = prob(r.trigger)
  const delta = prob(r.reduction)
  if (r.override_reason === 'riskonly_policy')
    return `RiskOnly chọn server có rủi ro trễ hạn thấp nhất: ${C} (rủi ro ${prob(rc)}). Khi bằng nhau thì ưu tiên delay ước lượng nhỏ hơn.`
  if (!r.guard_enabled)
    return r.q
      ? `Runtime Guard tắt. DDQN chọn ${C} vì Q-value lớn nhất.`
      : `Runtime Guard tắt. ${r.policy} chọn ${C} theo luật của thuật toán.`
  if (r.override_reason === 'risk_above_trigger')
    return `Rủi ro trễ hạn tại server đề xuất ${P} là ${prob(rp)} > θ = ${theta}. Guard chuyển sang ${C} (rủi ro ${prob(rc)}), giảm ${prob(rp - rc)} ≥ δ = ${delta}.`
  if (r.override_reason === 'insufficient_reduction')
    return `Rủi ro tại ${P} là ${prob(rp)} > θ = ${theta}, nhưng không server nào giảm rủi ro được ít nhất δ = ${delta}. Guard giữ ${P}.`
  return `Rủi ro tại server đề xuất ${P} là ${prob(rp)} ≤ θ = ${theta}. Guard không can thiệp.`
}

export function DecisionInspector({ record, now, onClose }: { record: InspectRecord; now: number; onClose: () => void }) {
  const r = record
  const done = r.end <= now
  const headingRef = useRef<HTMLHeadingElement>(null)
  const triggerRef = useRef<HTMLElement | null>(null)

  useEffect(() => {
    const active = document.activeElement
    if (active instanceof HTMLElement && active.dataset.inspectRequest === String(r.req_id)) {
      triggerRef.current = active
    }
    headingRef.current?.focus()
  }, [r.req_id])

  const close = () => {
    onClose()
    triggerRef.current?.focus()
  }
  return (
    <Card>
      <div className="mb-3 flex items-start justify-between">
        <div>
          <h2 ref={headingRef} tabIndex={-1} className="text-sm font-semibold">Chi tiết định tuyến · Yêu cầu #{r.req_id}</h2>
          <p className="mt-0.5 text-xs text-muted">
            Đến lúc {sec(r.t)} · hàm {r.func_id}
            {r.complexity ? ` (${r.complexity})` : ''} · deadline {sec(r.deadline)} ·{' '}
            {r.source === 'injected' ? 'yêu cầu chèn' : 'yêu cầu từ dữ liệu'}
          </p>
        </div>
        <button onClick={close} className="rounded px-2 text-muted hover:text-ink" aria-label="Đóng">
          Đóng
        </button>
      </div>

      <p className="mb-3 rounded-lg bg-slate-50 px-3 py-2 text-sm">{explain(r)}</p>

      <TableScroll label="Quan sát và rủi ro theo máy chủ" min="40rem">
        <table className="w-full text-xs tabular-nums">
          <thead className="text-left text-muted">
            <tr>
              <th className="py-1">Máy chủ</th>
              <th title="Theo quan sát của router">Chờ ngắn nhất</th>
              <th title="Theo quan sát của router">Backlog TB</th>
              <th title="Theo quan sát của router">Chờ dài nhất</th>
              <th title="Theo quan sát của router">Worker bận</th>
              <th>Q-value</th>
              <th title="Theo quan sát của guard">Chờ (guard)</th>
              <th title="P(trễ hạn) = survival của demand bank">Rủi ro trễ hạn</th>
            </tr>
          </thead>
          <tbody>
            {[0, 1, 2].map((j) => (
              <tr key={j} className={`border-t border-line ${j === r.chosen ? 'bg-blue-50' : ''}`}>
                <td className="py-1.5">
                  <span className="mr-1.5 inline-block h-2.5 w-2.5 rounded-sm" style={{ background: SERVER_COLORS[j] }} />
                  {NAMES[j]}
                  {j === r.proposed && <span className="ml-1 text-muted">đề xuất</span>}
                  {j === r.chosen && <span className="ml-1 font-semibold text-brand">chọn</span>}
                </td>
                <td>{sec(r.obs[j][0])}</td>
                <td>{sec(r.obs[j][1])}</td>
                <td>{sec(r.obs[j][2])}</td>
                <td>{Math.round(r.obs[j][3] * 100)}%</td>
                <td>{r.q ? f3(r.q[j]) : <span className="text-muted">không áp dụng</span>}</td>
                <td>{sec(r.wait[j])}</td>
                <td className={r.risk[j] > r.trigger ? 'text-bad' : ''}>{prob(r.risk[j])}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </TableScroll>

      <div className="mt-3 grid gap-x-6 sm:grid-cols-2 gap-y-1 text-xs text-muted">
        <span>Quan sát của router: {OBS[r.observer_router as keyof typeof OBS] ?? r.observer_router}</span>
        <span>Quan sát của guard: {OBS[r.observer_guard as keyof typeof OBS] ?? r.observer_guard}</span>
        {r.guard_enabled && (
          <span>
            Ngưỡng guard: θ = {prob(r.trigger)}, δ = {prob(r.reduction)}
          </span>
        )}
      </div>

      <div className="mt-3 border-t border-line pt-3 text-sm">
        {done ? (
          <span className={r.missed ? 'text-bad' : 'text-ok'}>
            {r.missed ? 'Trễ hạn' : 'Đúng hạn'}: chờ {sec(r.queue_wait)} + xử lý {sec(r.service)} = độ trễ {sec(r.latency)} (hạn xử lý{' '}
            {sec(r.deadline)}), tại máy chủ {NAMES[r.chosen]} worker {r.worker + 1}
          </span>
        ) : (
          <span className="text-muted">
            {r.start > now ? 'Đang chờ trong hàng đợi' : 'Đang xử lý'} tại máy chủ {NAMES[r.chosen]}. Kết quả hiện khi yêu cầu hoàn tất.
          </span>
        )}
      </div>
    </Card>
  )
}
