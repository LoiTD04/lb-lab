import { expect, test } from '@playwright/test'

const SHOTS = '../work/e2e/screenshots'

test('Mô phỏng: từng bước, Decision Inspector, chạy, chèn request', async ({ page }) => {
  await page.goto('/simulation')
  await expect(page.getByText('Verified Simulation:', { exact: false })).toBeVisible({ timeout: 30_000 })
  await expect(page.getByText('Load Balancer')).toBeVisible()

  // từng bước: đúng 1 request được định tuyến
  await page.getByRole('button', { name: 'Từng bước' }).click()
  await expect(page.getByText(/Request 1\//)).toBeVisible({ timeout: 30_000 }) // lần đầu numba biên dịch kernel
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

test('So sánh nhanh: preset Guard override, bảng có cột Paper, phân tích override', async ({ page }) => {
  test.setTimeout(240_000)
  await page.goto('/comparison?tab=fast')
  await page.getByRole('button', { name: 'Guard override' }).click()
  await page.getByLabel('Độ dài (phút)').selectOption('20')
  await page.getByRole('button', { name: 'Chạy so sánh' }).click()
  await expect(page.getByText('Bảng tổng hợp')).toBeVisible({ timeout: 180_000 })
  await expect(page.locator('table tbody tr')).toHaveCount(4)
  await expect(page.getByText('một đoạn').first()).toBeVisible() // đoạn 20 phút: không so số paper
  await expect(page.getByText('Phân tích Guard override')).toBeVisible()
  await expect(page.getByText('Cứu được')).toBeVisible()
  await page.setViewportSize({ width: 1440, height: 2700 }) // nội dung cuộn trong <main>: nới khung để chụp đủ
  await page.waitForTimeout(800)
  await page.screenshot({ path: `${SHOTS}/comparison-fast.png` })
})

test('So sánh trực quan: hai phiên cùng luồng vào, chèn request, lưu, chạy lại trùng', async ({ page }) => {
  test.setTimeout(180_000)
  await page.goto('/comparison?tab=visual')
  await page.getByRole('button', { name: 'Oracle ↔ Estimated' }).click()
  await expect(page.locator('svg text').filter({ hasText: 'Load Balancer' })).toHaveCount(2, { timeout: 30_000 })
  await page.getByLabel('Tốc độ hiển thị').fill('7')
  await page.getByRole('button', { name: '▶ Chạy' }).click()
  await page.waitForTimeout(2000)
  await page.getByRole('button', { name: '+ Burst 20' }).click()
  await page.waitForTimeout(1500)
  await page.screenshot({ path: `${SHOTS}/comparison-visual.png`, fullPage: true })
  await page.getByRole('button', { name: 'Chạy đến hết' }).click()
  await expect(page.getByText('Đã chạy hết đoạn')).toBeVisible({ timeout: 60_000 })
  await expect(page.getByText('Chỉ số hai bên', { exact: false })).toBeVisible()
  await page.getByRole('button', { name: 'Lưu vào Lịch sử' }).click()
  const saved = page.getByRole('link', { name: /Đã lưu #\d+/ })
  await expect(saved).toBeVisible({ timeout: 20_000 })
  await saved.click()
  await expect(page.getByText('So sánh trực quan ·', { exact: false })).toBeVisible()
  await expect(page.getByRole('heading', { name: /Lịch can thiệp/ })).toBeVisible()
  await page.getByRole('button', { name: 'Chạy lại' }).click()
  await expect(page.getByText('✓ Trùng tuyệt đối')).toBeVisible({ timeout: 90_000 })
  await page.screenshot({ path: `${SHOTS}/history-rerun.png`, fullPage: true })
})

test('Lịch sử: danh sách, so sánh hai lượt, bản in', async ({ page }) => {
  await page.goto('/history')
  await expect(page.locator('table tbody tr').first()).toBeVisible({ timeout: 20_000 })
  const boxes = page.locator('table tbody input[type=checkbox]:not([disabled])')
  await boxes.nth(0).check()
  await boxes.nth(1).check()
  await expect(page.getByText(/So sánh lượt #\d+ và #\d+/)).toBeVisible()
  await page.screenshot({ path: `${SHOTS}/history.png`, fullPage: true })
  const href = await page.locator('table tbody a').first().getAttribute('href')

  // xuất CSV tổng hợp từ trang chi tiết
  await page.goto(href!)
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('link', { name: 'Tải CSV tổng hợp' }).click(),
  ])
  expect(download.suggestedFilename()).toMatch(/^exp\d+_summary\.csv$/)
  const csv = await (await download.createReadStream()).toArray()
  const text = Buffer.concat(csv).toString('utf-8')
  expect(text.startsWith('﻿experiment,mode,kind,title')).toBeTruthy()
  expect(text.split('\n').length).toBeGreaterThan(4)

  await page.goto(`${href}/print`)
  await expect(page.getByRole('heading', { name: 'Kết quả' })).toBeVisible({ timeout: 20_000 })
  await expect(page.getByRole('button', { name: 'In / lưu PDF' })).toBeVisible()
})
