import { expect, test } from '@playwright/test'

const SHOTS = '../work/e2e/screenshots'

test('Mô phỏng: từng bước, Decision Inspector, chạy, chèn request', async ({ page }) => {
  await page.goto('/simulation')
  await expect(page.getByText('Verified Simulation:', { exact: false })).toBeVisible({ timeout: 30_000 })
  await expect(page.getByText('Load Balancer')).toBeVisible()

  // từng bước: đúng 1 request được định tuyến
  await page.getByRole('button', { name: 'Từng bước' }).click()
  await expect(page.getByText(/Request 1\//)).toBeVisible()
  await page.locator('table tbody tr').filter({ hasText: /^0/ }).first().click()
  await expect(page.getByText('Decision Inspector · request #0')).toBeVisible()
  await expect(page.getByText('Q-value')).toBeVisible()

  // chạy ở tốc độ cao một lúc rồi tạm dừng
  await page.getByLabel('Tốc độ hiển thị').fill('7')
  await page.getByRole('button', { name: '▶ Chạy' }).click()
  await expect(page.getByText(/đã hoàn tất [1-9]/)).toBeVisible({ timeout: 20_000 })
  await page.waitForTimeout(2500)
  await page.screenshot({ path: `${SHOTS}/simulation-running.png`, fullPage: true })
  await page.getByRole('button', { name: '❚❚ Tạm dừng' }).click()

  // chèn request nặng: chuyển sang Interactive Simulation
  await page.getByRole('button', { name: '+ Request nặng' }).click()
  await expect(page.getByText('Interactive Simulation', { exact: false }).first()).toBeVisible()
  await page.getByRole('button', { name: 'Từng bước' }).click()
  const injectedRow = page.locator('table tbody tr').filter({ hasText: '+10000000' })
  await expect(injectedRow).toBeVisible()
  await injectedRow.click()
  await expect(page.getByText('Decision Inspector · request #10000000')).toBeVisible()
  await page.screenshot({ path: `${SHOTS}/simulation-inspector.png`, fullPage: true })

  // chạy đến hết đoạn
  await page.getByRole('button', { name: 'Chạy đến hết' }).click()
  await expect(page.getByText('Đã chạy hết đoạn')).toBeVisible({ timeout: 60_000 })

  // reset: về lại Verified
  await page.getByRole('button', { name: 'Reset' }).click()
  await expect(page.getByText('Verified Simulation:', { exact: false })).toBeVisible()
  await expect(page.getByText(/Request 0\//)).toBeVisible()
})

test('Cấu hình không tương thích bị khóa', async ({ page }) => {
  await page.goto('/simulation')
  await expect(page.getByText('Load Balancer')).toBeVisible({ timeout: 30_000 })
  const policy = page.getByRole('combobox').first()
  await policy.selectOption('LeastWork')
  // LeastWork chỉ chạy với Oracle: ô quan sát bị khóa
  await expect(page.getByRole('combobox').nth(1)).toBeDisabled()
  await page.getByRole('button', { name: 'Áp dụng' }).click()
  await expect(page.locator('svg text').filter({ hasText: 'LeastWork' })).toBeVisible({ timeout: 30_000 })
  await expect(page.getByText('Runtime Deadline Guard: OFF')).toBeVisible()
})

test('Tổng quan hiện trạng thái phiên gần nhất', async ({ page }) => {
  await page.goto('/simulation')
  await expect(page.getByText('Load Balancer')).toBeVisible({ timeout: 30_000 })
  await page.getByRole('button', { name: 'Từng bước' }).click()
  await expect(page.getByText(/Request 1\//)).toBeVisible()
  await page.goto('/')
  await expect(page.getByText('Server A')).toBeVisible({ timeout: 10_000 })
  await expect(page.getByText('Server C')).toBeVisible()
  await expect(page.getByText('Đang tải...')).toHaveCount(0)
  await page.screenshot({ path: `${SHOTS}/dashboard.png`, fullPage: true })
})

test('Thực nghiệm: Benchmark Explorer và Verified Simulation', async ({ page }) => {
  await page.goto('/benchmark')
  await expect(page.getByText('Bảng tổng hợp', { exact: false })).toBeVisible({ timeout: 30_000 })
  await expect(page.getByText('194/295')).toBeVisible()
  await page.getByRole('button', { name: 'Transfer Azure 2021' }).click()
  await expect(page.getByText('40/40 dòng', { exact: false })).toBeVisible()
  await page.getByRole('button', { name: 'Verified Simulation' }).click()
  await expect(page.getByText('Cấu hình', { exact: true })).toBeVisible()
})
