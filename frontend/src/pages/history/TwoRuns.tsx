/** So sánh hai lượt chạy trong Lịch sử: cấu hình và chỉ số của từng arm, cạnh nhau. */
import { useQueries } from '@tanstack/react-query'
import { checkpointLabel, observationLabel, workloadLabel } from '../../i18n/experiment'
import { Card, TableScroll } from '../../components/ui'
import { type ArmOut, type ExperimentOut, labApi } from '../../services/api'
import { ms, pct } from '../benchmark/labels'

const METRICS: [string, (a: ArmOut) => string][] = [
  ['Request', (a) => a.result!.n.toLocaleString('vi-VN')],
  ['Trễ hạn', (a) => pct(a.result!.violation_rate)],
  ['Mean', (a) => ms(a.result!.mean_ms)],
  ['P95', (a) => ms(a.result!.p95_ms)],
  ['P99', (a) => ms(a.result!.p99_ms)],
  ['Override', (a) => pct(a.result!.override_rate, 2)],
]

export function armConfig(a: ArmOut) {
  const parts = [a.policy]
  if (a.family !== 'none') parts.push(checkpointLabel(a.family, a.seed))
  if (a.observer_router !== '-') parts.push(observationLabel(a.observer_router, a.observer_guard))
  return parts.join(' · ')
}

export function sliceText(a: ArmOut, readable = false) {
  const end = a.slice_end === null ? 'hết' : a.slice_end.toLocaleString('vi-VN')
  const key = readable ? workloadLabel(a.workload_key, true) ?? a.workload_key : a.workload_key
  return `${key ?? '—'} [${a.slice_start.toLocaleString('vi-VN')}, ${end})`
}

export function TwoRuns({ ids, onClose }: { ids: [number, number]; onClose: () => void }) {
  const qs = useQueries({ queries: ids.map((id) => ({ queryKey: ['experiment', id], queryFn: () => labApi.experiment(id) })) })
  const runs = qs.map((q) => q.data).filter(Boolean) as ExperimentOut[]
  return (
    <Card>
      <div className="mb-3 flex items-center justify-between">
        <h2 className="text-sm font-semibold">So sánh lượt #{ids[0]} và #{ids[1]}</h2>
        <button onClick={onClose} className="text-xs text-muted underline">
          Đóng
        </button>
      </div>
      {runs.length < 2 ? (
        <p className="text-sm text-muted">Đang tải...</p>
      ) : (
        <>
          <TableScroll label="Chỉ số của hai lượt chạy" min="48rem">
            <table className="w-full text-sm tabular-nums">
              <thead className="text-left text-xs text-muted">
                <tr>
                  <th className="py-1.5">Lượt</th>
                  <th>Cấu hình</th>
                  <th>Tải đầu vào và đoạn chạy</th>
                  <th>Tải</th>
                  {METRICS.map(([l]) => (
                    <th key={l}>{l}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {runs.flatMap((e) =>
                  e.arms
                    .filter((a) => a.result)
                    .map((a, k) => (
                      <tr key={a.id} className={`border-t ${k === 0 ? 'border-ink/30' : 'border-line'}`}>
                        <td className="py-1.5">{k === 0 ? `#${e.id}` : ''}</td>
                        <td className="font-sans">{armConfig(a)}</td>
                        <td className="text-xs text-muted">{sliceText(a, true)}</td>
                        <td>×{a.load_scale.toLocaleString('vi-VN')}</td>
                        {METRICS.map(([l, f]) => (
                          <td key={l}>{f(a)}</td>
                        ))}
                      </tr>
                    )),
                )}
              </tbody>
            </table>
          </TableScroll>
          <Notes runs={runs} />
        </>
      )}
    </Card>
  )
}

function Notes({ runs }: { runs: ExperimentOut[] }) {
  const [a, b] = runs
  const arms = [...a.arms, ...b.arms]
  const sessions = arms.flatMap((arm) => arm.result?.check.session ? [arm.result.check.session] : [])
  const notes: string[] = []
  const slice = (arm: ArmOut) => [arm.workload_key, arm.slice_start, arm.slice_end]
  const sameSlice = sameConditions(a, b, (arm) => JSON.stringify(slice(arm)))
  if (!sameSlice) notes.push('Hai lượt khác tải đầu vào hoặc đoạn chạy.')
  if (!sameConditions(a, b, (arm) => JSON.stringify(sameSlice ? [...slice(arm), arm.load_scale] : arm.load_scale))) {
    notes.push('Hai lượt khác hệ số tải ban đầu.')
  }
  if (sessions.some((s) => s.commands.some((cmd) => cmd.type === 'load_scale'))) {
    notes.push('Có thay đổi hệ số tải trong phiên. Kiểm tra lịch can thiệp của từng lượt.')
  }
  if (a.injections || b.injections || sessions.some((s) => s.commands.some((cmd) => cmd.type === 'inject'))) {
    notes.push('Có yêu cầu chèn thêm. Kiểm tra lịch can thiệp của từng lượt.')
  }
  if (new Set(sessions.map((s) => s.until_abs)).size > 1 ||
    (sessions.length < arms.length && sessions.some((s) => !s.finished))) {
    notes.push('Các kết quả được tính ở những mốc dừng khác nhau.')
  }
  if (a.mode !== b.mode) notes.push('Hai lượt khác chế độ mô phỏng.')
  if (!notes.length) return <p className="mt-2 text-xs text-muted">Cùng tải đầu vào, đoạn chạy và hệ số tải. Kết quả được hiển thị cạnh nhau để tra cứu.</p>
  return (
    <ul className="mt-2 list-disc pl-5 text-xs text-amber-700">
      {notes.map((n) => (
        <li key={n}>{n}</li>
      ))}
      <li>Dùng trang So sánh để chạy một phép đối chứng trên cùng đầu vào.</li>
    </ul>
  )
}

function sameConditions(a: ExperimentOut, b: ExperimentOut, signature: (arm: ArmOut) => string) {
  const left = new Set(a.arms.map(signature))
  const right = new Set(b.arms.map(signature))
  return left.size === right.size && [...left].every((value) => right.has(value))
}
