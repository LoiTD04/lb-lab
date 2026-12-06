import { useQuery } from '@tanstack/react-query'
import { useMemo, useState } from 'react'
import { AXIS, Chart } from '../../components/Chart'
import { Card } from '../../components/ui'
import { vi } from '../../i18n/vi'
import { type BenchmarkRow, type BenchmarkSummary, labApi } from '../../services/api'
import { BUDGET, configLabel, ms, num, pct, SOURCE_LABEL } from './labels'

const PREFERRED = ['violations', 'violation_rate', 'met_budget', 'mean_ms', 'p95_ms', 'p99_ms', 'override_rate',
  'violation_mean', 'p95_ms_mean', 'feasibility_rate', 'necessary_violation_floor', 'requests', 'offered_load',
  'intrinsic_fraction', 'pooled_bound_fraction', 'load']

const SOURCE_NOTE: Record<string, string> = {
  transfer2021:
    'Trên cửa sổ dự trữ Azure 2021, cả 40/40 dòng đều không đạt ngưỡng 0,5% (vi phạm từ khoảng 1,7% đến 29%), và bật Runtime Guard làm vi phạm tăng. Kết quả hiển thị đầy đủ, không lược bỏ.',
  heuristics: 'Source chỉ lưu bảng tổng hợp trên 10 trace (trung bình và độ lệch chuẩn), không có số từng trace.',
  feasibility:
    'Cận dưới số vi phạm bắt buộc theo dung lượng/deadline. Đây là điều kiện cần, không phải phép thử đủ về khả thi.',
}

const OBS_ORDER = (s: BenchmarkSummary) => (s.observer_router === 'O' ? 0 : s.observer_router === 'E' ? 1 : 2)

export function ExplorerPanel() {
  const sources = useQuery({ queryKey: ['bm-sources'], queryFn: labApi.benchmarkSources })
  const [group, setGroup] = useState('guard2019')
  const [day, setDay] = useState('')
  const [seed, setSeed] = useState('')
  const filter = { family_group: group, day, seed }

  const allRows = useQuery({ queryKey: ['bm-rows', group], queryFn: () => labApi.benchmarkRows({ family_group: group }) })
  const summary = useQuery({
    queryKey: ['bm-summary', group, day, seed],
    queryFn: () => labApi.benchmarkSummary(filter),
    // Oracle trước Estimated, giữ thứ tự gốc trong cùng nhóm
    select: (d) => [...d].sort((a, b) => OBS_ORDER(a) - OBS_ORDER(b)),
  })

  const days = useMemo(() => uniq(allRows.data?.map((r) => r.day)), [allRows.data])
  const seeds = useMemo(() => uniq(allRows.data?.map((r) => (r.seed === null ? null : String(r.seed)))), [allRows.data])
  const rows = useMemo(
    () => (allRows.data ?? []).filter((r) => (!day || r.day === day) && (!seed || String(r.seed) === seed)),
    [allRows.data, day, seed],
  )

  const pick = (g: string) => {
    setGroup(g)
    setDay('')
    setSeed('')
  }

  if (sources.isError) return <Card>{vi.error}</Card>
  const current = sources.data?.find((s) => s.family_group === group)

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-end gap-3">
        <div className="flex flex-wrap gap-1 rounded-lg border border-line bg-panel p-1">
          {sources.data?.map((s) => (
            <button
              key={s.family_group}
              onClick={() => pick(s.family_group)}
              className={`rounded-md px-3 py-1.5 text-sm ${
                group === s.family_group ? 'bg-brand text-white' : 'text-muted hover:text-ink'
              }`}
            >
              {SOURCE_LABEL[s.family_group] ?? s.family_group}
            </button>
          ))}
        </div>
        <Select label="Ngày" value={day} onChange={setDay} options={days} />
        <Select label="Seed" value={seed} onChange={setSeed} options={seeds} />
        <a
          href={labApi.benchmarkExportUrl(filter)}
          className="ml-auto rounded-md border border-line bg-panel px-3 py-1.5 text-sm hover:border-brand"
        >
          Xuất CSV
        </a>
      </div>

      {current && (
        <p className="text-xs text-muted">
          Nguồn:{' '}
          {current.files.map((f) => (
            <span key={f.path} className="mr-3">
              <span className="font-mono">{f.path}</span> ({f.rows} dòng): {f.title}
            </span>
          ))}
        </p>
      )}
      {SOURCE_NOTE[group] && (
        <div className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-2.5 text-sm text-amber-800">
          {SOURCE_NOTE[group]}
        </div>
      )}

      {summary.data && summary.data.some((s) => s.violation_rate !== undefined) && (
        <>
          <Card title="Tỉ lệ vi phạm deadline trung bình theo cấu hình (vạch: ngưỡng 0,5%)">
            <ViolationChart data={summary.data} />
          </Card>
          <SummaryTable data={summary.data} />
        </>
      )}

      <RowsTable rows={rows} loading={allRows.isLoading} />
    </div>
  )
}

function ViolationChart({ data }: { data: BenchmarkSummary[] }) {
  const items = data.filter((d) => d.violation_rate !== undefined)
  const labels = items.map(configLabel)
  const option = useMemo(
    () => ({
      grid: { left: 24, right: 64, top: 8, bottom: 24, containLabel: true },
      tooltip: {
        trigger: 'axis',
        axisPointer: { type: 'shadow' },
        formatter: (p: { dataIndex: number }[]) => {
          const d = items[p[0].dataIndex]
          return `<b>${labels[p[0].dataIndex]}</b><br/>Vi phạm TB: ${pct(d.violation_rate)}<br/>Đạt ngưỡng: ${
            d.met_budget ?? '—'
          }/${d.rows} dòng<br/>P99 TB: ${ms(d.p99_ms)}`
        },
      },
      xAxis: { type: 'value', ...AXIS, axisLabel: { ...AXIS.axisLabel, formatter: (v: number) => `${num(v * 100, 2)}%` } },
      yAxis: { type: 'category', data: labels, inverse: true, ...AXIS, splitLine: { show: false } },
      series: [
        {
          type: 'bar',
          data: items.map((d) => d.violation_rate),
          barMaxWidth: 14,
          itemStyle: { color: '#2563eb', borderRadius: [0, 4, 4, 0] },
          label: { show: true, position: 'right', color: '#334155', fontSize: 11, formatter: (p: { value: number }) => pct(p.value) },
          markLine: {
            symbol: 'none',
            data: [{ xAxis: BUDGET }],
            lineStyle: { color: '#0f172a', type: 'dashed', width: 1 },
            label: { formatter: '0,5%', color: '#0f172a' },
          },
        },
      ],
    }),
    [items, labels],
  )
  return <Chart option={option} height={Math.max(160, items.length * 30 + 40)} />
}

function SummaryTable({ data }: { data: BenchmarkSummary[] }) {
  return (
    <Card title="Bảng tổng hợp (trung bình các dòng đã lọc)">
      <table className="w-full text-sm">
        <thead className="text-left text-xs text-muted">
          <tr>
            <th className="py-1.5">Cấu hình</th>
            <th>Số dòng</th>
            <th>Vi phạm TB</th>
            <th>Đạt ngưỡng 0,5%</th>
            <th>Mean</th>
            <th>P95</th>
            <th>P99</th>
            <th>Override</th>
          </tr>
        </thead>
        <tbody className="tabular-nums">
          {data.map((d, i) => (
            <tr key={i} className="border-t border-line">
              <td className="py-1.5">{configLabel(d)}</td>
              <td>{d.rows}</td>
              <td>{pct(d.violation_rate)}</td>
              <td>{d.met_budget === undefined ? '—' : `${d.met_budget}/${d.rows}`}</td>
              <td>{ms(d.mean_ms)}</td>
              <td>{ms(d.p95_ms)}</td>
              <td>{ms(d.p99_ms)}</td>
              <td>{pct(d.override_rate, 2)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </Card>
  )
}

const PAGE = 50

function RowsTable({ rows, loading }: { rows: BenchmarkRow[]; loading: boolean }) {
  const [page, setPage] = useState(0)
  const cols = useMemo(() => {
    const keys = new Set(rows.flatMap((r) => Object.keys(r.metrics)))
    return PREFERRED.filter((k) => keys.has(k)).slice(0, 8)
  }, [rows])
  const pages = Math.max(1, Math.ceil(rows.length / PAGE))
  const view = rows.slice(page * PAGE, page * PAGE + PAGE)
  if (loading) return <Card>{vi.loading}</Card>
  return (
    <Card title={`Dữ liệu gốc (${rows.length} dòng)`}>
      <div className="overflow-x-auto">
        <table className="w-full text-xs">
          <thead className="text-left text-muted">
            <tr>
              <th className="py-1.5">Dòng</th>
              <th>Workload</th>
              <th>Seed</th>
              <th>Cấu hình</th>
              {cols.map((c) => (
                <th key={c}>{c}</th>
              ))}
            </tr>
          </thead>
          <tbody className="tabular-nums">
            {view.map((r) => (
              <tr key={r.id} className="border-t border-line">
                <td className="py-1 font-mono text-muted" title={r.source_file}>
                  {r.source_row}
                </td>
                <td>{r.workload_key ?? r.day ?? '—'}</td>
                <td>{r.seed ?? '—'}</td>
                <td>{configLabel(r)}</td>
                {cols.map((c) => (
                  <td key={c}>{fmt(r.metrics[c])}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {pages > 1 && (
        <div className="mt-3 flex items-center gap-2 text-xs">
          <button disabled={page === 0} onClick={() => setPage(page - 1)} className="rounded border border-line px-2 py-1 disabled:opacity-40">
            Trước
          </button>
          <span>
            Trang {page + 1}/{pages}
          </span>
          <button disabled={page >= pages - 1} onClick={() => setPage(page + 1)} className="rounded border border-line px-2 py-1 disabled:opacity-40">
            Sau
          </button>
        </div>
      )}
    </Card>
  )
}

function fmt(v: unknown) {
  if (v === null || v === undefined) return '—'
  if (typeof v === 'boolean') return v ? '✓' : '✗'
  if (typeof v === 'number') return Number.isInteger(v) ? v.toLocaleString('vi-VN') : v.toLocaleString('vi-VN', { maximumSignificantDigits: 5 })
  return String(v)
}

function uniq(values: (string | null | undefined)[] | undefined): string[] {
  return [...new Set((values ?? []).filter((v): v is string => !!v))].sort()
}

export function Select({ label, value, onChange, options, all = 'Tất cả' }: {
  label: string
  value: string
  onChange: (v: string) => void
  options: (string | { value: string; label: string })[]
  all?: string | null
}) {
  return (
    <label className="flex flex-col gap-1 text-xs text-muted">
      {label}
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="rounded-md border border-line bg-panel px-2 py-1.5 text-sm text-ink"
      >
        {all !== null && <option value="">{all}</option>}
        {options.map((o) =>
          typeof o === 'string' ? (
            <option key={o} value={o}>
              {o}
            </option>
          ) : (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ),
        )}
      </select>
    </label>
  )
}
