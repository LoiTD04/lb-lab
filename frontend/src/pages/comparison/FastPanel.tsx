/** Fast Comparison: tối đa 6 arm chạy batch trên cùng đoạn trace, trả kết quả tổng hợp và phân tích. */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { Card, ModeBadge } from '../../components/ui'
import { experimentLabel, experimentTitle } from '../../i18n/experiment'
import { vi } from '../../i18n/vi'
import { type CompatRule, type FastArmIn, type Workload, api, labApi } from '../../services/api'
import { ARM_COLORS, ArmPicker, MAX_ARMS, PRESETS, PresetButtons, type Slice, SlicePicker, armLabel, ruleOf } from './arms'
import { FastResults } from './FastResults'

type Arm = Omit<FastArmIn, 'label'>

export function FastPanel() {
  const compat = useQuery({ queryKey: ['compat'], queryFn: () => api.compat() })
  const workloads = useQuery({ queryKey: ['workloads'], queryFn: () => api.workloads() })
  const [params, setParams] = useSearchParams()
  const runId = params.get('run') ? Number(params.get('run')) : null
  if (compat.isError || workloads.isError) return <Card>{vi.error}</Card>
  if (!compat.data || !workloads.data) return <Card>{vi.loading}</Card>
  return (
    <div className="flex flex-col gap-5">
      <Editor rules={compat.data} workloads={workloads.data} onCreated={(id) => setParams({ tab: 'fast', run: String(id) })} />
      <Recent selected={runId} onSelect={(id) => setParams({ tab: 'fast', run: String(id) })} />
      {runId ? <RunView id={runId} /> : <Card>Chọn cấu hình và bấm “Chạy so sánh”, hoặc chọn một lượt cũ.</Card>}
    </div>
  )
}

function Editor({ rules, workloads, onCreated }: { rules: CompatRule[]; workloads: Workload[]; onCreated: (id: number) => void }) {
  const qc = useQueryClient()
  const first = PRESETS[0]
  const [slice, setSlice] = useState<Slice>({
    group: first.group,
    workload_key: workloads.find((w) => w.group === first.group)?.key ?? '',
    start_minute: 0,
    duration_minutes: null,
  })
  const [arms, setArms] = useState<Arm[]>(first.fast)
  const [preset, setPreset] = useState<string | undefined>(first.id)

  const invalid = arms.filter((a) => !ruleOf(rules, a, slice.group))
  const labels = arms.map(armLabel)
  const duplicate = new Set(labels).size !== labels.length
  const run = useMutation({
    mutationFn: () =>
      labApi.createFast({
        workload_key: slice.workload_key,
        start_minute: slice.start_minute,
        duration_minutes: slice.duration_minutes,
        arms: arms.map((a, i) => ({ ...a, label: labels[i] })),
      }),
    onSuccess: (r) => {
      qc.invalidateQueries({ queryKey: ['experiments'] })
      onCreated(r.id)
    },
  })
  const full = slice.start_minute === 0 && slice.duration_minutes === null

  return (
    <Card title="Cấu hình so sánh nhanh">
      <div className="flex flex-col gap-4">
        <PresetButtons
          active={preset}
          onPick={(p) => {
            setPreset(p.id)
            setArms(p.fast)
            setSlice({ group: p.group, workload_key: workloads.find((w) => w.group === p.group)?.key ?? '', start_minute: 0, duration_minutes: null })
          }}
        />
        <SlicePicker
          workloads={workloads}
          value={slice}
          onChange={(s) => {
            setSlice(s)
            setPreset(undefined)
          }}
        />
        <div className="flex flex-col gap-2">
          {arms.map((a, i) => (
            <div key={i} className="flex items-end gap-2">
              <span className="mb-2 h-3 w-3 shrink-0 rounded-sm" style={{ background: ARM_COLORS[i] }} />
              <div className="min-w-0 flex-1">
                <ArmPicker
                  label={`Cấu hình ${i + 1}`}
                  rules={rules}
                  group={slice.group}
                  value={a}
                  onChange={(v) => {
                    setArms(arms.map((x, k) => (k === i ? v : x)))
                    setPreset(undefined)
                  }}
                />
              </div>
              <button
                onClick={() => setArms(arms.filter((_, k) => k !== i))}
                disabled={arms.length <= 1}
                className="mb-0.5 rounded-md border border-line px-2 py-1.5 text-xs disabled:opacity-40"
                aria-label={`Bỏ cấu hình ${i + 1}`}
              >
                Bỏ
              </button>
            </div>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <button
            onClick={() => setArms([...arms, arms[arms.length - 1]])}
            disabled={arms.length >= MAX_ARMS}
            className="rounded-md border border-line px-3 py-1.5 text-sm disabled:opacity-40"
          >
            Thêm cấu hình ({arms.length}/{MAX_ARMS})
          </button>
          <button
            onClick={() => run.mutate()}
            disabled={run.isPending || invalid.length > 0 || duplicate || !slice.workload_key}
            className="rounded-md bg-brand px-4 py-1.5 text-sm font-medium text-white disabled:opacity-50"
          >
            {run.isPending ? 'Đang gửi...' : 'Chạy so sánh'}
          </button>
          <span className="text-xs text-muted">
            {full
              ? 'Nguyên workload: Verified Simulation, có đối chiếu số paper ở các ô mức V.'
              : slice.start_minute === 0
                ? 'Đoạn bắt đầu từ phút 0: vẫn đúng giao thức (Verified), đối chiếu kernel gốc; số paper tính trên nguyên workload nên không so.'
                : 'Đoạn không bắt đầu từ phút 0: Interactive Simulation, chỉ đối chiếu kernel gốc, không so số paper.'}
          </span>
        </div>
        {invalid.length > 0 && <p className="text-sm text-bad">Có cấu hình không thuộc ma trận tương thích của nhóm workload này, hãy chọn lại.</p>}
        {duplicate && <p className="text-sm text-bad">Có hai cấu hình trùng nhau.</p>}
        {run.isError && <p className="text-sm text-bad">{(run.error as Error).message}</p>}
      </div>
    </Card>
  )
}

function Recent({ selected, onSelect }: { selected: number | null; onSelect: (id: number) => void }) {
  const list = useQuery({
    queryKey: ['experiments', 'fast'],
    queryFn: () => labApi.experiments(undefined, 'fast', 30),
    refetchInterval: (q) =>
      q.state.data?.some((e) => e.status === 'pending' || e.status === 'running') || (selected && !q.state.data?.some((e) => e.id === selected))
        ? 1000
        : false,
  })
  if (!list.data?.length) return null
  const status = { pending: 'chờ', running: 'đang chạy', done: 'xong', failed: 'lỗi' } as const
  return (
    <label className="flex flex-wrap items-center gap-2 text-sm text-muted">
      Lượt so sánh
      <select
        value={selected ?? ''}
        onChange={(e) => onSelect(Number(e.target.value))}
        className="w-full min-w-0 max-w-xl rounded-md border border-line bg-panel px-2 py-1.5 text-sm text-ink"
        aria-label="Chọn lượt so sánh"
      >
        {selected === null && <option value="">Chọn một lượt cũ…</option>}
        {list.data.map((e) => (
          <option key={e.id} value={e.id}>
            #{e.id} {experimentLabel(e.title, e.arms[0]?.workload_key)} ({status[e.status]})
          </option>
        ))}
      </select>
    </label>
  )
}

function RunView({ id }: { id: number }) {
  const q = useQuery({
    queryKey: ['experiment', id],
    queryFn: () => labApi.experiment(id),
    refetchInterval: (s) => (s.state.data && ['pending', 'running'].includes(s.state.data.status) ? 800 : false),
  })
  const e = q.data
  if (!e) return <Card>{vi.loading}</Card>
  const { title, workload } = experimentTitle(e.title, e.arms[0]?.workload_key)
  const head = (
    <div className="mb-1 flex flex-wrap items-center justify-between gap-3">
      <div>
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="text-sm font-semibold">#{e.id} {title}</h2>
          <ModeBadge mode={e.mode === 'verified' ? 'verified' : 'interactive'} />
        </div>
        {workload && <p className="mt-1 text-xs text-muted">{workload}</p>}
      </div>
      <Link to={`/history/${e.id}`} className="text-sm text-brand hover:underline">
        Mở trong Lịch sử
      </Link>
    </div>
  )
  if (e.status === 'failed')
    return (
      <Card>
        {head}
        <p className="text-sm text-bad">{e.error}</p>
      </Card>
    )
  if (e.status !== 'done') {
    const done = e.logs?.filter((l) => l.message.includes('kernel gốc')).length ?? 0
    return (
      <Card>
        {head}
        <p className="text-sm text-muted">
          Đang chạy SimCore và kernel gốc để đối chiếu: {done}/{e.arms.length} cấu hình hoàn tất.
        </p>
      </Card>
    )
  }
  return (
    <div className="flex flex-col gap-3">
      {head}
      <FastResults exp={e} />
    </div>
  )
}
