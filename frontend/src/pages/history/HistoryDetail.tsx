/** Chi tiết một lượt chạy: cấu hình, lịch can thiệp, kết quả, đối chiếu, chạy lại, xuất CSV/PDF. */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { Card, ModeBadge, PageHeader, TableScroll } from '../../components/ui'
import { vi } from '../../i18n/vi'
import { type ExperimentOut, type SavedSession, labApi } from '../../services/api'
import { ArmView } from '../benchmark/VerifiedPanel'
import { num } from '../benchmark/labels'
import { FastResults } from '../comparison/FastResults'
import { fmtTime } from '../simulation/SimulationPage'
import { fmtDate, kindLabel } from './HistoryPage'
import { armConfig, sliceText } from './TwoRuns'
import { experimentTitle } from '../../i18n/experiment'

export function HistoryDetail() {
  const id = Number(useParams().id)
  const q = useQuery({
    queryKey: ['experiment', id],
    queryFn: () => labApi.experiment(id),
    refetchInterval: (s) => {
      const e = s.state.data
      if (!e) return false
      const waitingFlag = e.title?.startsWith('Chạy lại') && e.status === 'done' && e.arms.some((a) => a.result && a.result.check.identical === undefined)
      return ['pending', 'running'].includes(e.status) || waitingFlag ? 800 : false
    },
  })
  const e = q.data
  const { title, workload } = experimentTitle(e?.title ?? null, e?.arms[0]?.workload_key)
  return (
    <div>
      <PageHeader
        title={e ? `#${e.id}${title ? ` ${title}` : ''}` : 'Lịch sử'}
        subtitle={e ? [kindLabel(e), workload, `Tạo lúc ${fmtDate(e.created_at)}`].filter(Boolean).join(' · ') : undefined}
        right={e && <ModeBadge mode={e.mode === 'verified' ? 'verified' : 'interactive'} />}
      />
      <div className="flex flex-col gap-5 p-6">
        <Link to="/history" className="text-sm text-brand hover:underline">
          ← Về danh sách
        </Link>
        {q.isError ? <Card>{vi.error}</Card> : !e ? <Card>{vi.loading}</Card> : <Body e={e} />}
      </div>
    </div>
  )
}

function Body({ e }: { e: ExperimentOut }) {
  const qc = useQueryClient()
  const nav = useNavigate()
  const rerun = useMutation({
    mutationFn: () => labApi.rerun(e.id),
    onSuccess: (r) => {
      qc.invalidateQueries({ queryKey: ['experiments'] })
      nav(`/history/${r.id}`)
    },
  })
  const origin = e.arms.find((a) => a.result?.check.rerun_of_experiment)?.result?.check
  const session = e.arms[0]?.result?.check.session
  return (
    <>
      <Card>
        <div className="flex flex-wrap items-center gap-3">
          <button
            onClick={() => rerun.mutate()}
            disabled={e.status !== 'done' || rerun.isPending}
            className="rounded-md bg-brand px-4 py-1.5 text-sm font-medium text-white disabled:opacity-50"
            title="Tạo lượt mới cùng cấu hình (và cùng lịch can thiệp), chạy lại rồi so với bản này"
          >
            {rerun.isPending ? 'Đang gửi...' : 'Chạy lại'}
          </button>
          <a href={labApi.summaryCsvUrl(e.id)} className="rounded-md border border-line px-3 py-1.5 text-sm hover:border-brand">
            Tải CSV tổng hợp
          </a>
          <Link to={`/history/${e.id}/print`} target="_blank" className="rounded-md border border-line px-3 py-1.5 text-sm hover:border-brand">
            In / lưu PDF
          </Link>
          {rerun.isError && <span className="text-sm text-bad">{(rerun.error as Error).message}</span>}
        </div>
        {origin && (
          <p className={`mt-3 text-sm ${e.arms.every((a) => a.result?.check.identical) ? 'text-ok' : 'text-bad'}`}>
            {e.arms.every((a) => a.result?.check.identical) ? 'Trùng tuyệt đối' : 'Khác'} với lượt gốc{' '}
            <Link to={`/history/${origin.rerun_of_experiment}`} className="underline">
              #{origin.rerun_of_experiment}
            </Link>{' '}
            (so số request, trễ hạn, P95, P99, override và dấu vân tay SHA-256 của toàn bộ latency từng arm).
          </p>
        )}
        {e.status === 'done' && e.title?.startsWith('Chạy lại') && !origin && <p className="mt-3 text-sm text-muted">Đang so với lượt gốc...</p>}
      </Card>

      {e.status === 'failed' && (
        <Card title="Lỗi">
          <p className="text-sm text-bad">{e.error}</p>
        </Card>
      )}
      {(e.status === 'pending' || e.status === 'running') && <Card>Đang chạy...</Card>}

      <ConfigCard e={e} />
      {session && <Interventions s={session} stopT={e.arms[0]?.result?.check.summary?.t} />}

      {e.status === 'done' && (
        <>
          <FastResults exp={e} />
          {e.kind !== 'fast' && (
            <div className="flex flex-col gap-5">
              {e.arms.map((a) => (
                <ArmView key={a.id} expId={e.id} arm={a} />
              ))}
            </div>
          )}
        </>
      )}

      {e.logs && e.logs.length > 0 && (
        <Card title="Nhật ký">
          <ul className="flex flex-col gap-1 text-xs">
            {e.logs.map((l, i) => (
              <li key={i} className={l.level === 'error' ? 'text-bad' : 'text-muted'}>
                <span className="tabular-nums">{fmtDate(l.ts)}</span> · {l.message}
              </li>
            ))}
          </ul>
        </Card>
      )}
    </>
  )
}

export function ConfigCard({ e }: { e: ExperimentOut }) {
  return (
    <Card title="Cấu hình">
      <TableScroll label="Cấu hình từng lượt" min="48rem">
        <table className="w-full text-sm">
          <thead className="text-left text-xs text-muted">
            <tr>
              <th className="py-1.5">Arm</th>
              <th>Thuật toán · checkpoint · quan sát</th>
              <th>Mã tải đầu vào và đoạn yêu cầu</th>
              <th>Tải ban đầu</th>
              <th>Mức</th>
            </tr>
          </thead>
          <tbody>
            {e.arms.map((a) => (
              <tr key={a.id} className="border-t border-line">
                <td className="py-1.5">{a.label}</td>
                <td>{armConfig(a)}</td>
                <td className="tabular-nums">{sliceText(a)}</td>
                <td>×{num(a.load_scale, 1)}</td>
                <td>{a.result?.check.level ?? '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </TableScroll>
    </Card>
  )
}

export function Interventions({ s, stopT }: { s: SavedSession; stopT?: number | null }) {
  return (
    <Card title={`Lịch can thiệp (${s.commands.length} lệnh)${stopT != null ? ` · lưu tại t = ${fmtTime(stopT)}` : ''}${s.finished ? ' · đã chạy hết đoạn' : ''}`}>
      {!s.commands.length ? (
        <p className="text-sm text-muted">Không can thiệp: chạy đúng trace và tải gốc.</p>
      ) : (
        <ul className="flex flex-col gap-1 text-sm tabular-nums">
          {s.commands.map((c, i) => (
            <li key={i}>
              <span className="inline-block w-14 text-muted">{fmtTime(c.t)}</span>
              {c.type === 'load_scale'
                ? `Đổi cường độ tải thành ×${num(c.value ?? 1, 1)}`
                : `Chèn ${c.requests?.length ?? 0} request (${c.kind})`}
            </li>
          ))}
        </ul>
      )}
      <p className="mt-2 text-xs text-muted">
        Request chèn vào được lưu nguyên (hàm, service demand, deadline, thời điểm), nên Chạy lại phát lại đúng các request đó, không lấy mẫu lại.
      </p>
    </Card>
  )
}
