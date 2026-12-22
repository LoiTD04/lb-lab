import { expect, test } from '@playwright/test'

test('Tổng quan chưa có phiên chỉ hiển thị cấu hình máy chủ', async ({ page }) => {
  await page.route('**/api/sessions/latest', route => route.fulfill({ json: { active: 0, latest: null } }))
  await page.goto('/')
  await expect(page.locator('.worker-strip')).toHaveCount(3)
  for (const [i, n] of [4, 3, 2].entries()) {
    await expect(page.locator('.worker-strip').nth(i).locator('span')).toHaveCount(n)
  }
  await expect(page.locator('.server-readings dd')).toHaveText(Array(12).fill('—'))
  await expect(page.getByText('Khớp SHA256')).toBeVisible()
})

test('Giữ một phiên khi chuyển trang, tạm dừng và chạy đến hết', async ({ page }) => {
  const nav = (name: string) => page.getByRole('navigation').getByRole('link', { name, exact: true }).click()
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  const count = async () => Number((await page.getByText(/^Đã định tuyến /).innerText()).replace(/\D/g, ''))
  let configurations = 0
  page.on('websocket', ws => {
    if (ws.url().endsWith('/ws/session')) ws.on('framesent', ({ payload }) => {
      if (JSON.parse(payload.toString()).type === 'configure') configurations++
    })
  })
  await page.goto('/')
  await nav('Mô phỏng')
  const speed = page.getByLabel('Tốc độ hiển thị')
  await speed.selectOption('2')
  await button('Chạy').click()
  await expect(page.getByText(/đã hoàn tất [1-9]/)).toBeVisible({ timeout: 30000 })
  await nav('Tổng quan')
  await expect(page.getByText('Đang mở', { exact: true })).toBeVisible()
  const first = await count()
  await expect.poll(count).toBeGreaterThan(first)
  const busyWorkers = () => page.locator('.worker-strip span').evaluateAll(els =>
    els.filter(el => getComputedStyle(el).backgroundColor !== 'rgb(227, 234, 240)').length)
  await expect.poll(busyWorkers).toBeGreaterThan(0)
  await page.screenshot({ path: '../work/e2e/dashboard-live.png' })
  await nav('Lịch sử')
  await nav('Mô phỏng')
  await expect(speed).toHaveValue('2')
  await button('Tạm dừng').click()
  await expect(button('Chạy')).toBeVisible()
  await nav('Tổng quan')
  await nav('Mô phỏng')
  await expect(button('Chạy')).toBeVisible()
  await button('Chạy đến hết').click()
  await expect(page.locator('progress + div').filter({ hasText: /Đã hoàn tất.*Thời lượng đầu vào.*Thời gian mô phỏng/ })).toBeVisible({ timeout: 15000 })
  await nav('Tổng quan')
  await expect(page.locator('.server-readings dd:nth-child(2)')).toHaveText(['0/4', '0/3', '0/2'])
  await expect(page.locator('.server-readings dd:nth-child(4)')).toHaveText(['0', '0', '0'])
  await expect.poll(busyWorkers).toBe(0)
  await nav('Mô phỏng')
  await expect(page.locator('progress + div').filter({ hasText: /Đã hoàn tất.*Thời lượng đầu vào.*Thời gian mô phỏng/ })).toBeVisible()
  expect(configurations).toBe(1)
})
