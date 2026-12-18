import { expect, test } from '@playwright/test'

test('Chèn tải: phân phối đúng 20 yêu cầu, đánh dấu biểu đồ và xóa khi đặt lại', async ({ page }) => {
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  const received = [0, 0, 0]
  page.on('websocket', ws => ws.on('framereceived', ({ payload }) => {
    const frame = JSON.parse(payload.toString())
    for (const row of frame.sample ?? []) if (row.source === 'injected') received[row.server]++
  }))
  await page.goto('/simulation')
  await page.getByLabel('Tốc độ hiển thị').selectOption('1')
  await button('Chạy').click()
  await expect(page.getByText(/đã hoàn tất [1-9]/)).toBeVisible({ timeout: 30000 })
  await button('Tạo tải đột biến (20)').click()
  const graph = page.locator('.topology-frame')
  await expect(graph.locator('circle[stroke="#7c3aed"]').first()).toBeVisible()
  await expect.poll(() => received.reduce((a, b) => a + b)).toBe(20)
  await button('Tạm dừng').click()
  const labels = graph.locator('text').filter({ hasText: 'Chèn +' })
  await expect(labels).toHaveText(received.filter(Boolean).map(n => `Chèn +${n}`))
  await expect(page.getByText(/^Chèn 20 ·/)).toBeVisible()
  await expect(page.locator('tbody tr').filter({ hasText: 'Chèn +' })).toHaveCount(20)
  await page.screenshot({ path: '../work/e2e/chen-tai.png', fullPage: true })
  await button('Đặt lại').click()
  await expect(labels).toHaveCount(0)
  await expect(page.getByText(/^Chèn 20 ·/)).toHaveCount(0)
  await expect(page.locator('tbody tr').filter({ hasText: 'Chèn +' })).toHaveCount(0)
})
