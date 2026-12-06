/** Lịch sử thí nghiệm: danh sách mọi lượt chạy (Verified, So sánh nhanh, phiên tương tác, So sánh trực quan). */
import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Card, ModeBadge, PageHeader } from '../../components/ui'
import { vi } from '../../i18n/vi'
import { type ExperimentOut, labApi } from '../../services/api'
import { StatusBadge } from '../benchmark/VerifiedPanel'
import { Select } from '../benchmark/ExplorerPanel'
import { TwoRuns } from './TwoRuns'

export function kindLabel(e: ExperimentOut) {
  if (e.kind === 'fast') return 'So sánh nhanh'
  if (e.kind === 'visual') return 'So sánh trực quan'
  return e.arms.some((a) => a.result?.live) ? 'Phiên tương tác' : 'Verified (batch)'
}

export const fmtDate = (s: string | null) => (s ? new Date(s).toLocaleString('vi-VN', { dateStyle: 'short', timeStyle: 'short' }) : '—')

export function HistoryPage() {
  const [mode, setMode] = useState('')
  const [kind, setKind] = useState('')
  const [picked, setPicked] = useState<number[]>([])
  const list = useQuery({
    queryKey: ['experiments', 'history', mode, kind],
    queryFn: () => labApi.experiments(mode || undefined, kind || undefined, 200),
    refetchInterval: (q) => (q.state.data?.some((e) => e.status === 'pending' || e.status === 'running') ? 1500 : false),
  })
  const toggle = (id: number) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p.slice(-1), id]))

  return (
    <div>
      <PageHeader title="Lịch sử" subtitle="Mọi lượt chạy đã lưu: xem lại cấu hình và kết quả, so sánh hai lượt, chạy lại để kiểm tái lập, xuất CSV/PDF" />
      <div className="flex flex-col gap-5 p-6">
        <Card>
          <div className="flex flex-wrap items-end gap-4">
            <div className="w-48">
              <Select
                label="Chế độ"
                value={mode}
                onChange={setMode}
                options={[
                  { value: 'verified', label: vi.modes.verified },
                  { value: 'interactive', label: vi.modes.interactive },
                ]}
              />
            </div>
            <div className="w-48">
              <Select
                label="Loại"
                value={kind}
                onChange={setKind}
                options={[
                  { value: 'session', label: 'Verified / phiên tương tác' },
                  { value: 'fast', label: 'So sánh nhanh' },
                  { value: 'visual', label: 'So sánh trực quan' },
                ]}
              />
            </div>
            <p className="ml-auto text-xs text-muted">Đánh dấu hai lượt để so sánh cạnh nhau.</p>
          </div>
        </Card>

        {picked.length === 2 && <TwoRuns ids={picked as [number, number]} onClose={() => setPicked([])} />}

        <Card>
          {list.isError ? (
            vi.error
          ) : !list.data ? (
            vi.loading
          ) : !list.data.length ? (
            <p className="text-sm text-muted">Chưa có lượt chạy nào.</p>
          ) : (
            <table className="w-full text-sm [&_td]:pr-3 [&_th]:pr-3 [&_th]:whitespace-nowrap">
              <thead className="text-left text-xs text-muted">
                <tr>
                  <th className="w-8 py-1.5" />
                  <th>#</th>
                  <th>Thời điểm</th>
                  <th>Tiêu đề</th>
                  <th>Loại</th>
                  <th>Chế độ</th>
                  <th>Arm</th>
                  <th>Can thiệp</th>
                  <th>Trạng thái</th>
                  <th>Tái lập</th>
                </tr>
              </thead>
              <tbody>
                {list.data.map((e) => {
                  const rerun = e.arms.find((a) => a.result?.check.identical !== undefined)
                  return (
                    <tr key={e.id} className="border-t border-line hover:bg-slate-50">
                      <td className="py-1.5">
                        <input
                          type="checkbox"
                          aria-label={`Chọn lượt ${e.id} để so sánh`}
                          checked={picked.includes(e.id)}
                          onChange={() => toggle(e.id)}
                          disabled={e.status !== 'done'}
                        />
                      </td>
                      <td className="tabular-nums">{e.id}</td>
                      <td className="whitespace-nowrap tabular-nums text-muted">{fmtDate(e.created_at)}</td>
                      <td>
                        <Link to={`/history/${e.id}`} className="text-brand hover:underline">
                          {e.title}
                        </Link>
                      </td>
                      <td className="whitespace-nowrap">{kindLabel(e)}</td>
                      <td className="whitespace-nowrap">
                        <ModeBadge mode={e.mode === 'verified' ? 'verified' : 'interactive'} />
                      </td>
                      <td className="tabular-nums">{e.arms.length}</td>
                      <td className="whitespace-nowrap tabular-nums">{e.injections ? `${e.injections} request` : '—'}</td>
                      <td>
                        <StatusBadge e={e} />
                      </td>
                      <td className="text-xs">
                        {rerun ? (
                          e.arms.every((a) => a.result?.check.identical) ? (
                            <span className="text-ok">✓ trùng #{rerun.result?.check.rerun_of_experiment}</span>
                          ) : (
                            <span className="text-bad">✗ khác bản gốc</span>
                          )
                        ) : (
                          <span className="text-muted">—</span>
                        )}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          )}
        </Card>
      </div>
    </div>
  )
}
