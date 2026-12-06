import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ExplorerPanel } from './ExplorerPanel'
import { configLabel, pct } from './labels'

const DATA: Record<string, unknown> = {
  '/api/benchmark/sources': [
    { family_group: 'guard2019', rows: 2, files: [{ path: 'results/x.csv', title: 'Guard', rows: 2 }] },
    { family_group: 'transfer2021', rows: 0, files: [] },
  ],
  '/api/benchmark/rows': [
    { id: 1, source_file: 'results/x.csv', source_row: 2, dataset: '2019', day: 'd08', workload_key: '2019-d08-1',
      seed: 42, method: 'Fixed-DDQN', checkpoint_family: 'oracle_l2', observer_router: 'O', observer_guard: '-',
      guard: false, metrics: { violations: 766, violation_rate: 0.00623 } },
  ],
  '/api/benchmark/summary': [
    { method: 'Fixed-DDQN', checkpoint_family: 'oracle_l2', observer_router: 'O', observer_guard: '-', rows: 295,
      violation_rate: 0.00475, met_budget: 194, p99_ms: 2200 },
  ],
}

describe('Benchmark Explorer', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('định dạng nhãn', () => {
    expect(pct(0.00475)).toBe('0,475%')
    expect(configLabel({ method: 'Fixed-DDQN+Guard', checkpoint_family: 'estimated_ft', observer_router: 'E', observer_guard: 'O' }))
      .toBe('Fixed-DDQN+Guard · est-ft · E/O')
  })

  it('hiện bảng tổng hợp và dữ liệu gốc từ API', async () => {
    vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} })
    vi.stubGlobal('fetch', vi.fn(async (url: string) => ({ ok: true, json: async () => DATA[url.split('?')[0]] })))
    render(
      <QueryClientProvider client={new QueryClient()}>
        <ExplorerPanel />
      </QueryClientProvider>,
    )
    expect(await screen.findByText('194/295')).toBeInTheDocument()
    expect(await screen.findByText('Dữ liệu gốc (1 dòng)')).toBeInTheDocument()
    expect(screen.getByText('Xuất CSV')).toHaveAttribute('href', expect.stringContaining('family_group=guard2019'))
  })
})
