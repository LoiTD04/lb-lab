import { useQuery } from '@tanstack/react-query'
import { useMemo, useState } from 'react'
import { AXIS, Chart } from '../../components/Chart'
import { Card, TableScroll } from '../../components/ui'
import { checkpointLabel, workloadLabel } from '../../i18n/experiment'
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
const EMPTY_FILTERS = { day: '', seed: '', method: '', family: '', workload_key: '' }

export function ExplorerPanel() {
  const sources = useQuery({ queryKey: ['bm-sources'], queryFn: labApi.benchmarkSources })
  const [group, setGroup] = useState('guard2019')
  const [filters, setFilters] = useState(EMPTY_FILTERS)
  const filter = { family_group: group, ...filters }
  const hasFilters = Object.values(filters).some(Boolean)

  const allRows = useQuery({ queryKey: ['bm-rows', group], queryFn: () => labApi.benchmarkRows({ family_group: group }) })
  const filteredRows = useQuery({
    queryKey: ['bm-filtered-rows', filter],
    queryFn: () => labApi.benchmarkRows(filter),
    enabled: hasFilters,
  })
  const summary = useQuery({
    queryKey: ['bm-summary', filter],
    queryFn: () => labApi.benchmarkSummary(filter),
    // Oracle trước Estimated, giữ thứ tự gốc trong cùng nhóm
    select: (d) => [...d].sort((a, b) => OBS_ORDER(a) - OBS_ORDER(b)),
  })

  const options = useMemo(() => {
    const rows = allRows.data
    return {
      days: uniq(rows?.map((r) => r.day)),
      seeds: uniq(rows?.map((r) => r.seed === null ? null : String(r.seed))),
      methods: uniq(rows?.map((r) => r.method)),
      families: uniq(rows?.map((r) => r.checkpoint_family)).map((value) => ({ value, label: checkpointLabel(value) })),
      workloads: uniq(rows?.map((r) => r.workload_key)).map((value) => ({ value, label: workloadLabel(value, true) ?? value })),
    }
  }, [allRows.data])
  const results = hasFilters ? filteredRows : allRows
  const rows = results.data ?? []
  const advancedCount = [filters.method, filters.family, filters.workload_key].filter(Boolean).length
  const updateFilter = (key: keyof typeof EMPTY_FILTERS, value: string) =>
    setFilters((previous) => ({ ...previous, [key]: value }))

  const pick = (g: string) => {
    setGroup(g)
    setFilters(EMPTY_FILTERS)
  }

  if (sources.isError) return <Card>{vi.error}</Card>
  const current = sources.data?.find((s) => s.family_group === group)

  return (
    <div className="flex flex-col gap-6">
      <Card title="Nhóm kết quả nghiên cứu">
        <div className="flex flex-wrap gap-1.5">
          {sources.data?.map((s) => (
            <button
              key={s.family_group}
              onClick={() => pick(s.family_group)}
              aria-pressed={group === s.family_group}
              className={`rounded-md border px-3 py-1.5 text-sm ${
                group === s.family_group ? 'border-brand bg-brand text-white' : 'border-line text-muted hover:border-brand hover:text-brand'
              }`}
            >
              {SOURCE_LABEL[s.family_group] ?? s.family_group}
            </button>
          ))}
        </div>
        <div className="mt-4 flex flex-wrap items-end gap-3 border-t border-line pt-3">
          <Select label="Ngày" value={filters.day} onChange={(v) => updateFilter('day', v)} options={options.days} />
          <Select label="Seed" value={filters.seed} onChange={(v) => updateFilter('seed', v)} options={options.seeds} />
          {hasFilters && (
            <button type="button" onClick={() => setFilters(EMPTY_FILTERS)} className="px-2 py-1.5 text-sm text-brand hover:underline">
              Xóa bộ lọc
            </button>
          )}
          <a
            href={rows.length ? labApi.benchmarkExportUrl(filter) : undefined}
            aria-disabled={!rows.length}
            className="ml-auto rounded-md border border-line px-3 py-1.5 text-sm font-medium text-brand hover:border-brand aria-disabled:opacity-50"
          >
            Xuất CSV
          </a>
        </div>
        {(options.workloads.length > 0 || options.methods.length > 0 || options.families.length > 0) && (
          <details className="mt-3">
            <summary className="w-fit text-sm font-medium text-brand">
              Bộ lọc chi tiết{advancedCount > 0 && ` (${advancedCount} đang áp dụng)`}
            </summary>
            <div className="mt-2 grid gap-3 rounded-md bg-canvas p-3 lg:grid-cols-3">
              {options.workloads.length > 0 && (
                <Select label="Tải đầu vào" value={filters.workload_key} onChange={(v) => updateFilter('workload_key', v)} options={options.workloads} />
              )}
              {options.methods.length > 0 && (
                <Select label="Thuật toán" value={filters.method} onChange={(v) => updateFilter('method', v)} options={options.methods} />
              )}
              {options.families.length > 0 && (
                <Select label="Checkpoint" value={filters.family} onChange={(v) => updateFilter('family', v)} options={options.families} />
              )}
            </div>
          </details>
        )}
        {!!current?.files.length && (
          <details className="mt-3 text-xs text-muted">
            <summary className="w-fit font-medium">Nguồn dữ liệu ({current.files.length} tệp)</summary>
            <ul className="mt-2 space-y-2 rounded-md bg-canvas p-3">
              {current.files.map((f) => (
                <li key={f.path}>
                  <span className="font-medium text-ink">{f.title}</span> · {f.rows.toLocaleString('vi-VN')} dòng
                  <code className="mt-0.5 block break-all">{f.path}</code>
                </li>
              ))}
            </ul>
          </details>
        )}
      </Card>
      {SOURCE_NOTE[group] && (
        <div className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-2.5 text-sm text-amber-800">
          {SOURCE_NOTE[group]}
        </div>
      )}

      {summary.data && summary.data.some((s) => s.violation_rate !== undefined) && (
        <>
          <Card title="Tỉ lệ vi phạm deadline trung bình theo cấu hình (vạch: ngưỡng 0,5%)">
            <ViolationChart data={summary.data} group={group} />
          </Card>
          <SummaryTable data={summary.data} />
        </>
      )}

      {results.isError ? <Card>{vi.error}</Card> : (
        <RowsTable key={JSON.stringify(filter)} rows={rows} loading={results.isPending} />
      )}
    </div>
  )
}

function ViolationChart({ data, group }: { data: BenchmarkSummary[]; group: string }) {
  const items = data.filter((d) => d.violation_rate !== undefined)
  const labels = items.map(configLabel)
  const option = useMemo(
    () => ({
      backgroundColor: '#ffffff',
      animation: false,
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
            precision: 3,
            data: [{ xAxis: BUDGET }],
            lineStyle: { color: '#0f172a', type: 'dashed', width: 1 },
            label: { formatter: '0,5%', color: '#0f172a' },
          },
        },
      ],
    }),
    [items, labels],
  )
  return (
    <Chart
      option={option}
      height={Math.max(160, items.length * 30 + 40)}
      downloadFilename={`benchmark-${group}-ty-le-tre-han.svg`}
    />
  )
}

function SummaryTable({ data }: { data: BenchmarkSummary[] }) {
  return (
    <Card title="Bảng tổng hợp (trung bình các dòng đã lọc)">
      <TableScroll label="Tổng hợp kết quả nghiên cứu" min="44rem">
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
      </TableScroll>
    </Card>
  )
}

const PAGE = 50

function RowsTable({ rows, loading }: { rows: BenchmarkRow[]; loading: boolean }) {
  const [selectedPage, setPage] = useState(0)
  const cols = useMemo(() => {
    const keys = new Set(rows.flatMap((r) => Object.keys(r.metrics)))
    return PREFERRED.filter((k) => keys.has(k)).slice(0, 8)
  }, [rows])
  const pages = Math.max(1, Math.ceil(rows.length / PAGE))
  const page = Math.min(selectedPage, pages - 1)
  const view = rows.slice(page * PAGE, page * PAGE + PAGE)
  if (loading) return <Card>{vi.loading}</Card>
  if (!rows.length) return <Card title="Dữ liệu gốc (0 dòng)">Không có kết quả phù hợp với bộ lọc.</Card>
  return (
    <Card title={`Dữ liệu gốc (${rows.length} dòng)`}>
      <div className="overflow-x-auto">
        <TableScroll label="Dữ liệu nghiên cứu từng dòng" min="54rem">
          <table className="w-full text-xs">
            <thead className="text-left text-muted">
              <tr>
                <th className="py-1.5">Dòng</th>
                <th>Tải đầu vào</th>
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
        </TableScroll>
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
  if (typeof v === 'boolean') return v ? 'Có' : 'Không'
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
    <label className="flex min-w-0 max-w-full flex-col gap-1 text-xs text-muted">
      {label}
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="min-w-0 max-w-full rounded-md border border-line bg-panel px-2 py-1.5 text-sm text-ink"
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
