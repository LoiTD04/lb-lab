import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it } from 'vitest'
import App from './App'

function renderAt(path: string) {
  return render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter initialEntries={[path]}>
        <App />
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

describe('App', () => {
  it('hiện đủ 5 mục menu', () => {
    renderAt('/')
    const nav = screen.getByRole('navigation', { name: 'Điều hướng chính' })
    for (const label of ['Tổng quan', 'Mô phỏng', 'So sánh', 'Thực nghiệm', 'Lịch sử']) {
      expect(nav).toHaveTextContent(label)
    }
  })

  it('trang Mô phỏng có tiêu đề và mục cấu hình', () => {
    renderAt('/simulation')
    expect(screen.getByRole('heading', { name: 'Mô phỏng' })).toBeInTheDocument()
    expect(screen.getByText('Cấu hình mô phỏng')).toBeInTheDocument()
  })
})
