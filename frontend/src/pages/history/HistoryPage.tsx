/** Lịch sử thí nghiệm: danh sách mọi lượt chạy (Verified, So sánh nhanh, phiên tương tác, So sánh trực quan). */
import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { ModeBadge, PageHeader, TableScroll } from '../../components/ui'
import { vi } from '../../i18n/vi'
import { type ExperimentOut, labApi } from '../../services/api'
import { StatusBadge } from '../benchmark/VerifiedPanel'
import { Select } from '../benchmark/ExplorerPanel'
import { TwoRuns } from './TwoRuns'
import { experimentTitle } from '../../i18n/experiment'

export function kindLabel(e: ExperimentOut) {
  if (e.kind === 'fast') return 'So sánh nhanh'
  if (e.kind === 'visual') return 'So sánh trực quan'
  return e.arms.some((a) => a.result?.live) ? 'Phiên tương tác' : 'Chạy kiểm chứng'
}

export const fmtDate = (s: string | null) => (s ? new Date(s).toLocaleString('vi-VN', { dateStyle: 'short', timeStyle: 'short' }) : '—')
const dateFormat = new Intl.DateTimeFormat('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric' })
const timeFormat = new Intl.DateTimeFormat('vi-VN', { hour: '2-digit', minute: '2-digit' })

export function HistoryPage() {
  const [mode, setMode] = useState('')
  const [kind, setKind] = useState('')
  const [picked, setPicked] = useState<number[]>([])
  const [showComparison, setShowComparison] = useState(false)
  const list = useQuery({
    queryKey: ['experiments', 'history', mode, kind],
    queryFn: () => labApi.experiments(mode || undefined, kind || undefined, 200),
    refetchInterval: (q) => (q.state.data?.some((e) => e.status === 'pending' || e.status === 'running') ? 1500 : false),
  })
  const toggle = (id: number) => {
    setShowComparison(false)
    setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p.slice(-1), id]))
  }

  return (
    <div className="page-body history-page">
      <PageHeader
        title="Lịch sử"
        subtitle="Mở lại kết quả, so sánh hai lượt hoặc chạy lại cấu hình đã lưu."
        right={list.data && (
          <div className="history-count" aria-live="polite">
            <strong>{list.data.length.toLocaleString('vi-VN')}</strong>
            <span>lượt hiển thị</span>
          </div>
        )}
      />

      <section className="history-log lab-card" aria-label="Bộ lọc và lượt chạy">
        <div className="history-toolbar">
          <div className="history-filters">
            <Select
              label="Chế độ"
              value={mode}
              onChange={setMode}
              options={[
                { value: 'verified', label: 'Kiểm chứng' },
                { value: 'interactive', label: 'Tương tác' },
              ]}
            />
            <Select
              label="Loại"
              value={kind}
              onChange={setKind}
              options={[
                { value: 'session', label: 'Phiên đơn' },
                { value: 'fast', label: 'So sánh nhanh' },
                { value: 'visual', label: 'So sánh trực quan' },
              ]}
            />
          </div>
          <div className="history-actions">
            <p className="text-sm text-muted" role="status">{picked.length ? `Đã chọn ${picked.length}/2 lượt` : 'Chọn hai lượt để so sánh.'}</p>
            {picked.length === 2 && (
              <button type="button" className="history-compare-button" onClick={() => setShowComparison(true)}>
                So sánh hai lượt
              </button>
            )}
          </div>
        </div>

        {showComparison && picked.length === 2 && (
          <div className="history-comparison">
            <TwoRuns ids={picked as [number, number]} onClose={() => setShowComparison(false)} />
          </div>
        )}

        {!list.isError && !!list.data?.length && (
          <p className="history-scroll-hint">Cuộn ngang để xem các cột còn lại.</p>
        )}
        {list.isError ? (
          <p className="history-message text-bad">{vi.error}</p>
        ) : !list.data ? (
          <p className="history-message text-muted">{vi.loading}</p>
        ) : !list.data.length ? (
          <p className="history-message text-muted">Chưa có lượt chạy nào.</p>
        ) : (
          <TableScroll label="Danh sách lượt chạy" min="52rem">
            <table className="history-table w-full text-left text-sm">
              <thead>
                <tr>
                  <th scope="col"><span className="sr-only">Chọn lượt</span></th>
                  <th scope="col">Lượt chạy</th>
                  <th scope="col">Thời điểm</th>
                  <th scope="col">Loại và chế độ</th>
                  <th scope="col" className="text-center">Cấu hình</th>
                  <th scope="col">Can thiệp</th>
                  <th scope="col">Trạng thái</th>
                </tr>
              </thead>
              <tbody>
                {list.data.map((e) => {
                  const rerun = e.arms.find((a) => a.result?.check.identical !== undefined)
                  const { title, workload } = experimentTitle(e.title, e.arms[0]?.workload_key)
                  const selected = picked.includes(e.id)
                  const created = e.created_at ? new Date(e.created_at) : null
                  const detail = [title ? `#${e.id}` : null, workload].filter(Boolean).join(' · ')
                  return (
                    <tr key={e.id} data-selected={selected || undefined}>
                      <td>
                        <input
                          type="checkbox"
                          aria-label={`Chọn lượt ${e.id} để so sánh`}
                          checked={selected}
                          onChange={() => toggle(e.id)}
                          disabled={e.status !== 'done'}
                        />
                      </td>
                      <td className="history-run">
                        <Link to={`/history/${e.id}`} className="history-run-link">
                          {title ?? `Lượt #${e.id}`}
                          {detail && <span className="history-run-meta">{detail}</span>}
                        </Link>
                      </td>
                      <td className="history-date">
                        {created && Number.isFinite(created.getTime()) ? (
                          <time dateTime={e.created_at ?? undefined}>
                            {dateFormat.format(created)}
                            <span>{timeFormat.format(created)}</span>
                          </time>
                        ) : '—'}
                      </td>
                      <td className="history-kind">
                        <span className="block">{kindLabel(e)}</span>
                        <ModeBadge mode={e.mode === 'verified' ? 'verified' : 'interactive'} />
                      </td>
                      <td className="text-center tabular-nums">{e.arms.length}</td>
                      <td className="whitespace-nowrap tabular-nums">{e.injections ? `${e.injections} yêu cầu` : <span className="text-muted">—</span>}</td>
                      <td className="history-status">
                        <StatusBadge e={e} className="block font-semibold" />
                        {rerun && (
                          e.arms.every((a) => a.result?.check.identical) ? (
                            <span className="history-rerun text-ok">Trùng lượt #{rerun.result?.check.rerun_of_experiment}</span>
                          ) : (
                            <span className="history-rerun text-bad">Khác lượt gốc</span>
                          )
                        )}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </TableScroll>
        )}
      </section>
    </div>
  )
}
