/** Bản in một lượt chạy (dùng "In → Lưu thành PDF" của trình duyệt: giữ đúng font tiếng Việt, không cần thư viện PDF). */
import { experimentLabel } from '../../i18n/experiment'
import { useQuery } from '@tanstack/react-query'
import { useParams } from 'react-router-dom'
import { vi } from '../../i18n/vi'
import { type ArmOut, labApi } from '../../services/api'
import { ms, num, pct } from '../benchmark/labels'
import { fmtTime } from '../simulation/SimulationPage'
import { fmtDate, kindLabel } from './HistoryPage'
import { armConfig, sliceText } from './TwoRuns'

function verification(a: ArmOut) {
  const c = a.result!.check
  const parts: string[] = []
  if (c.kernel?.status === 'identical') parts.push('trùng kernel gốc')
  else if (c.kernel?.status === 'mismatch') parts.push(`lệch kernel gốc ${c.kernel.mismatched_requests} request`)
  if (c.paper) parts.push(c.paper.exact ? 'trùng số paper' : c.paper.within_tolerance ? 'trong dung sai so với paper' : 'lệch số paper')
  if (c.identical !== undefined) parts.push(c.identical ? `chạy lại trùng #${c.rerun_of_experiment}` : `chạy lại khác #${c.rerun_of_experiment}`)
  if (a.result!.live) parts.push('phiên tương tác')
  return parts.join('; ') || '—'
}

export function PrintPage() {
  const id = Number(useParams().id)
  const q = useQuery({ queryKey: ['experiment', id], queryFn: () => labApi.experiment(id) })
  const e = q.data
  if (q.isError) return <p className="p-8">{vi.error}</p>
  if (!e) return <p className="p-8">{vi.loading}</p>
  const session = e.arms[0]?.result?.check.session
  return (
    <div className="mx-auto max-w-[900px] bg-white p-10 text-[13px] text-ink print:p-0">
      <div className="mb-6 flex items-center justify-between print:hidden">
        <span className="text-sm text-muted">Bản in: dùng “In → Lưu thành PDF”.</span>
        <button onClick={() => window.print()} className="rounded-md bg-brand px-4 py-1.5 text-sm font-medium text-white">
          In / lưu PDF
        </button>
      </div>

      <header className="border-b border-ink pb-3">
        <div className="text-xs text-muted">{vi.appName}</div>
        <h1 className="mt-1 text-lg font-semibold">
          #{e.id} {experimentLabel(e.title, e.arms[0]?.workload_key)}
        </h1>
        <div className="mt-1 text-xs">
          {kindLabel(e)} · Chế độ: <b>{vi.modes[e.mode === 'verified' ? 'verified' : 'interactive']}</b> · Tạo lúc {fmtDate(e.created_at)}
          {e.finished_at && ` · Xong lúc ${fmtDate(e.finished_at)}`}
        </div>
        <p className="mt-2 text-xs text-muted">{vi.modeHint[e.mode === 'verified' ? 'verified' : 'interactive']}</p>
      </header>

      <h2 className="mt-5 mb-2 font-semibold">Cấu hình</h2>
      <table className="w-full border-collapse">
        <thead>
          <tr className="border-b border-line text-left text-xs text-muted">
            <th className="py-1">Arm</th>
            <th>Thuật toán · checkpoint · quan sát</th>
            <th>Workload · đoạn</th>
            <th>Tải</th>
            <th>Mức</th>
          </tr>
        </thead>
        <tbody>
          {e.arms.map((a) => (
            <tr key={a.id} className="border-b border-line">
              <td className="py-1">{a.label}</td>
              <td>{armConfig(a)}</td>
              <td className="tabular-nums">{sliceText(a)}</td>
              <td>×{num(a.load_scale, 1)}</td>
              <td>{a.result?.check.level ?? '—'}</td>
            </tr>
          ))}
        </tbody>
      </table>

      {session && session.commands.length > 0 && (
        <>
          <h2 className="mt-5 mb-2 font-semibold">Lịch can thiệp</h2>
          <ul className="tabular-nums">
            {session.commands.map((c, i) => (
              <li key={i}>
                {fmtTime(c.t)} · {c.type === 'load_scale' ? `cường độ tải ×${num(c.value ?? 1, 1)}` : `chèn ${c.requests?.length ?? 0} request (${c.kind})`}
              </li>
            ))}
          </ul>
        </>
      )}

      <h2 className="mt-5 mb-2 font-semibold">Kết quả</h2>
      <table className="w-full border-collapse tabular-nums">
        <thead>
          <tr className="border-b border-line text-left text-xs text-muted">
            <th className="py-1">Arm</th>
            <th>Request</th>
            <th>Trễ hạn</th>
            <th>Mean</th>
            <th>P95</th>
            <th>P99</th>
            <th>Override</th>
          </tr>
        </thead>
        <tbody>
          {e.arms
            .filter((a) => a.result)
            .map((a) => {
              const r = a.result!
              return (
                <tr key={a.id} className="border-b border-line">
                  <td className="py-1">{a.label}</td>
                  <td>{r.n.toLocaleString('vi-VN')}</td>
                  <td>
                    {pct(r.violation_rate)} {r.met_budget ? '(đạt 0,5%)' : '(vượt 0,5%)'}
                  </td>
                  <td>{ms(r.mean_ms)}</td>
                  <td>{ms(r.p95_ms)}</td>
                  <td>{ms(r.p99_ms)}</td>
                  <td>{pct(r.override_rate, 2)}</td>
                </tr>
              )
            })}
        </tbody>
      </table>

      <h2 className="mt-5 mb-2 font-semibold">Đối chiếu</h2>
      <ul>
        {e.arms
          .filter((a) => a.result)
          .map((a) => (
            <li key={a.id}>
              <b>{a.label}</b>: {verification(a)}
            </li>
          ))}
      </ul>
      <p className="mt-6 border-t border-line pt-2 text-[11px] text-muted">
        Số liệu sinh bởi SimCore (port bit-exact của simulator trong source nghiên cứu) với checkpoint DDQN thật. “Trùng số paper” nghĩa là sai
        số tương đối ≤ 1e-9 so với CSV tham chiếu; chỉ áp dụng cho cấu hình mức V chạy nguyên workload.
      </p>
    </div>
  )
}
