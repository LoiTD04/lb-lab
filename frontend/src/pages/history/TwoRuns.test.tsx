import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, expect, it } from 'vitest'
import type { ArmOut, ExperimentOut, SavedSession } from '../../services/api'
import { DEFAULT_CONFIG } from '../simulation/SimulationPage'
import { TwoRuns } from './TwoRuns'

afterEach(cleanup)

function arm(id: number, loadScale = 1, sliceEnd = 100): ArmOut {
  return {
    id, load_scale: loadScale, label: 'DDQN', policy: 'Fixed-DDQN', family: 'oracle_l2', seed: 42,
    observer_router: 'O', observer_guard: '-', workload_key: '2019-d08-10675309', workload_group: 'guard2019',
    slice_start: 0, slice_end: sliceEnd, result: null,
  }
}

function renderComparison(left: ArmOut[], right: ArmOut[]) {
  const client = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity } } })
  for (const [id, arms] of [[1, left], [2, right]] as const) {
    const experiment: ExperimentOut = {
      id, arms, kind: 'visual', mode: 'interactive', title: null, status: 'done', error: null,
      created_at: '2026-12-11T00:00:00Z', finished_at: null, injections: 0,
    }
    client.setQueryData(['experiment', id], experiment)
  }
  render(<QueryClientProvider client={client}><TwoRuns ids={[1, 2]} onClose={() => {}} /></QueryClientProvider>)
}

it('cảnh báo khi hai lượt có hệ số tải ban đầu khác nhau', () => {
  renderComparison([arm(1)], [arm(2, 1.2)])
  expect(screen.getByText('Hai lượt khác hệ số tải ban đầu.')).toBeInTheDocument()
})

it('cảnh báo khi một lượt có thêm đoạn chạy dù đã có đoạn chung', () => {
  renderComparison([arm(1)], [arm(2), arm(3, 1, 200)])
  expect(screen.getByText('Hai lượt khác tải đầu vào hoặc đoạn chạy.')).toBeInTheDocument()
})

it('nhận biết thay đổi hệ số tải trong phiên dù hệ số ban đầu giống nhau', () => {
  const session: SavedSession = {
    config: { ...DEFAULT_CONFIG, rng_seed: 42 }, commands: [{ t: 10, type: 'load_scale', value: 1.2 }],
    until_abs: 20, finished: true, mode: 'interactive',
  }
  const saved = arm(2)
  saved.result = {
    n: 100, violations: 0, violation_rate: 0, met_budget: true, mean_ms: 1, p95_ms: 2, p99_ms: 3,
    overrides: 0, override_rate: 0, wait_bias_ms: null, wait_mae_ms: null, runtime_s: 0,
    has_log: false, live: true, check: { level: 'V', session },
  }
  renderComparison([arm(1)], [saved])
  expect(screen.getByText(/Có thay đổi hệ số tải trong phiên/)).toBeInTheDocument()
})
