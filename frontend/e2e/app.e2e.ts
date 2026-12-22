import { expect, test } from '@playwright/test'

const SHOTS = process.env.LAB_E2E_SHOTS ?? '../work/e2e/screenshots'

test('Mô phỏng: từng bước, chi tiết định tuyến, chạy, chèn yêu cầu', async ({ page }) => {
  const sentSpeeds: number[] = []
  page.on('websocket', (ws) => {
    ws.on('framesent', ({ payload }) => {
      const message = JSON.parse(payload.toString())
      if (message.type === 'speed') sentSpeeds.push(message.value)
    })
  })
  await page.goto('/simulation')
  await expect(page.getByText('Mô phỏng kiểm chứng:', { exact: false })).toBeVisible({ timeout: 30_000 })
  await expect(page.getByText('Bộ cân bằng tải')).toBeVisible()

  // từng bước: đúng 1 request được định tuyến
  await page.getByRole('button', { name: 'Từng bước' }).click()
  await expect(page.getByText(/Yêu cầu 1\//)).toBeVisible({ timeout: 30_000 }) // lần đầu numba biên dịch kernel
  await page.getByRole('button', { name: 'Xem quyết định cho yêu cầu 0', exact: true }).press('Enter')
  await expect(page.getByText('Chi tiết định tuyến · Yêu cầu #0')).toBeVisible()
  await expect(page.getByText('Q-value')).toBeVisible()

  // chạy ở tốc độ cao một lúc rồi tạm dừng
  const speed = page.getByRole('combobox', { name: 'Tốc độ hiển thị' })
  const advancedSpeed = page.getByRole('button', { name: '×500', exact: true })
  await expect(advancedSpeed).toBeHidden()
  await expect(speed.locator('option[value="500"]')).toHaveCount(0)
  await page.getByText('Tốc độ nâng cao', { exact: true }).click()
  await advancedSpeed.click()
  await expect(speed).toHaveValue('500')
  await expect.poll(() => sentSpeeds).toContain(500)
  await speed.selectOption('50')
  await expect.poll(() => sentSpeeds).toContain(50)
  await page.getByText('Tốc độ nâng cao', { exact: true }).click()
  await page.getByRole('button', { name: 'Chạy', exact: true }).click()
  await expect(page.getByText(/đã hoàn tất [1-9]/)).toBeVisible({ timeout: 20_000 })
  await page.waitForTimeout(2500)
  await page.screenshot({ path: `${SHOTS}/simulation-running.png`, fullPage: true })
  await page.getByRole('button', { name: 'Tạm dừng' }).click()

  // chèn request nặng: chuyển sang Mô phỏng tương tác
  await page.getByRole('button', { name: 'Gửi yêu cầu nặng' }).click()
  await expect(page.getByText('Mô phỏng tương tác', { exact: true }).first()).toBeVisible()
  await page.getByRole('button', { name: 'Từng bước' }).click()
  const injectedRow = page.locator('table tbody tr').filter({ hasText: '+10000000' })
  await expect(injectedRow).toBeVisible()
  await injectedRow.getByRole('button', { name: /Xem quyết định/ }).click()
  await expect(page.getByText('Chi tiết định tuyến · Yêu cầu #10000000')).toBeVisible()
  await page.screenshot({ path: `${SHOTS}/simulation-inspector.png`, fullPage: true })

  // chạy đến hết đoạn
  await page.getByRole('button', { name: 'Chạy đến hết' }).click()
  await expect(page.locator('progress + div').filter({ hasText: /Đã hoàn tất.*Thời lượng đầu vào.*Thời gian mô phỏng/ })).toBeVisible({ timeout: 60_000 })

  // reset: về lại Verified
  await page.getByRole('button', { name: 'Đặt lại' }).click()
  await expect(page.getByText('Mô phỏng kiểm chứng:', { exact: false })).toBeVisible()
  await expect(page.getByText(/Yêu cầu 0\//)).toBeVisible()
})

test('Cấu hình không tương thích bị khóa', async ({ page }) => {
  await page.goto('/simulation')
  await expect(page.getByText('Bộ cân bằng tải')).toBeVisible({ timeout: 30_000 })
  await page.getByText('Cấu hình mô phỏng', { exact: true }).click()
  const policy = page.getByRole('combobox', { name: 'Thuật toán' })
  await policy.selectOption('LeastWork')
  // LeastWork chỉ chạy với Oracle: ô quan sát bị khóa
  await expect(page.getByRole('combobox', { name: 'Quan sát của bộ định tuyến' })).toBeDisabled()
  await page.getByRole('button', { name: 'Áp dụng' }).click()
  await expect(page.locator('svg text').filter({ hasText: 'LeastWork' })).toBeVisible({ timeout: 30_000 })
  await expect(page.getByText('Runtime Guard: Tắt')).toBeVisible()
})

test('Tổng quan hiện trạng thái phiên gần nhất', async ({ page }) => {
  await page.goto('/simulation')
  await expect(page.getByText('Bộ cân bằng tải')).toBeVisible({ timeout: 30_000 })
  await page.getByRole('button', { name: 'Từng bước' }).click()
  await expect(page.getByText(/Yêu cầu 1\//)).toBeVisible()
  await page.goto('/')
  await expect(page.getByText('Máy chủ A')).toBeVisible({ timeout: 10_000 })
  await expect(page.getByText('Máy chủ C')).toBeVisible()
  await expect(page.getByText('Khớp SHA256', { exact: true })).toBeVisible()
  await expect(page.getByText('Đang tải...')).toHaveCount(0)
  const latest = page.locator('section').filter({ has: page.getByRole('heading', { name: 'Phiên mô phỏng gần nhất' }) })
  await expect(latest.getByText('Azure 2019 · Ngày 08')).toBeVisible()
  await expect(latest.getByText('Oracle State', { exact: true })).toBeVisible()
  await expect(latest.getByText('2019-d08-10675309', { exact: true })).toBeHidden()
  await latest.getByText('Chi tiết cấu hình', { exact: true }).click()
  await expect(latest.getByText('2019-d08-10675309', { exact: true })).toBeVisible()
  await latest.getByText('Chi tiết cấu hình', { exact: true }).click()
  await page.screenshot({ path: `${SHOTS}/dashboard.png`, fullPage: true })
  await page.getByRole('link', { name: 'Xem tài nguyên' }).click()
  const checkArtifacts = page.getByRole('button', { name: 'Kiểm lại artifact' })
  const tasks = page.getByText('Tác vụ đang chạy', { exact: true })
  await expect(page.getByRole('heading', { name: 'Ma trận tương thích' })).toBeVisible()
  await expect(checkArtifacts).toBeHidden()
  await expect(tasks).toBeHidden()
  await page.getByText('Công cụ nâng cao', { exact: true }).click()
  await expect(checkArtifacts).toBeVisible()
  await expect(tasks).toBeVisible()
  // Bấm nhầm rồi chọn Hủy thì không được kiểm lại
  page.once('dialog', (d) => d.dismiss())
  await checkArtifacts.click()
  await expect(checkArtifacts).toHaveText('Kiểm lại artifact')
  await expect(page.getByText('Đã kiểm xong.')).toBeHidden()
})

test('Thực nghiệm: Benchmark Explorer và Verified Simulation', async ({ page }) => {
  await page.goto('/benchmark')
  await expect(page.getByText('Bảng tổng hợp', { exact: false })).toBeVisible({ timeout: 30_000 })
  await expect(page.getByText('194/295')).toBeVisible()
  const source = page.locator('details').filter({ hasText: 'Nguồn dữ liệu (' })
  const sourcePath = source.locator('code').first()
  await expect(sourcePath).toHaveText(/\.csv$/)
  await expect(sourcePath).toBeHidden()
  await source.locator('summary').click()
  await expect(sourcePath).toBeVisible()
  const data = page.getByRole('region', { name: 'Dữ liệu nghiên cứu từng dòng' }).locator('tbody tr')
  await page.getByRole('button', { name: 'Sau', exact: true }).click()
  await expect(page.getByText(/Trang 2\//)).toBeVisible()
  await page.getByRole('button', { name: 'Transfer Azure 2021' }).click()
  await expect(page.getByRole('button', { name: 'Transfer Azure 2021' })).toHaveAttribute('aria-pressed', 'true')
  await expect(page.getByText('40/40 dòng', { exact: false })).toBeVisible()
  await expect(data).toHaveCount(40)

  await page.getByRole('button', { name: 'Estimated fine-tuning', exact: true }).click()
  await page.getByRole('button', { name: 'Sau', exact: true }).click()
  await expect(page.getByText(/Trang 2\//)).toBeVisible()
  await page.getByText('Bộ lọc chi tiết', { exact: true }).click()
  await page.getByRole('combobox', { name: 'Tải đầu vào', exact: true }).selectOption('2019-d08-10675309')
  await expect(data).toHaveCount(20)
  await page.getByRole('combobox', { name: 'Thuật toán', exact: true }).selectOption('Fixed-DDQN+Guard')
  await page.getByRole('combobox', { name: 'Checkpoint', exact: true }).selectOption('estimated_ft')
  await page.getByRole('combobox', { name: 'Seed', exact: true }).selectOption('42')
  await expect(data).toHaveCount(1)
  const summary = page.getByRole('region', { name: 'Tổng hợp kết quả nghiên cứu' }).locator('tbody tr')
  await expect(summary).toHaveCount(1)
  await expect(summary.first()).toContainText('Fixed-DDQN+Guard · est-ft · E/E')

  const [csv] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('link', { name: 'Xuất CSV' }).click(),
  ])
  const csvText = Buffer.concat(await (await csv.createReadStream()).toArray()).toString('utf-8')
  expect(csvText.trim().split(/\r?\n/)).toHaveLength(2)
  expect(csvText).toContain('2019-d08-10675309,42,Fixed-DDQN+Guard,estimated_ft')

  const [chart] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Tải biểu đồ (SVG)', exact: true }).click(),
  ])
  expect(chart.suggestedFilename()).toBe('benchmark-finetune-ty-le-tre-han.svg')
  const svg = Buffer.concat(await (await chart.createReadStream()).toArray()).toString('utf-8')
  expect(svg).toMatch(/<svg[\s>]/)
  expect(svg).toContain('Fixed-DDQN+Guard · est-ft · E/E')

  await page.getByRole('combobox', { name: 'Ngày', exact: true }).selectOption('d09')
  await expect(page.getByText('Không có kết quả phù hợp với bộ lọc.')).toBeVisible()
  await expect(page.getByText('Xuất CSV', { exact: true })).toHaveAttribute('aria-disabled', 'true')
  await expect(page.getByRole('button', { name: 'Tải biểu đồ (SVG)' })).toHaveCount(0)
  await page.getByRole('button', { name: 'Xóa bộ lọc', exact: true }).click()
  await expect(page.getByText(/Trang 1\//)).toBeVisible()

  await page.getByRole('button', { name: 'Mô phỏng kiểm chứng' }).click()
  await expect(page.getByText('Cấu hình', { exact: true })).toBeVisible()
})

test('So sánh nhanh: preset Guard override, bảng có cột Paper, phân tích override', async ({ page }) => {
  test.setTimeout(240_000)
  await page.goto('/comparison?tab=fast')
  await page.getByRole('button', { name: 'Guard đổi tuyến' }).click()
  await page.getByLabel('Độ dài (phút)').selectOption('20')
  await page.getByRole('button', { name: 'Chạy so sánh' }).click()
  await expect(page.getByText('Bảng tổng hợp')).toBeVisible({ timeout: 180_000 })
  await expect(page.locator('table tbody tr')).toHaveCount(4)
  await expect(page.getByText('một đoạn').first()).toBeVisible() // đoạn 20 phút: không so số paper
  await expect(page.getByText('Phân tích Guard đổi tuyến')).toBeVisible()
  await expect(page.getByText('Cứu được')).toBeVisible()
  await page.setViewportSize({ width: 1440, height: 2700 }) // nội dung cuộn trong <main>: nới khung để chụp đủ
  await page.waitForTimeout(800)
  await page.screenshot({ path: `${SHOTS}/comparison-fast.png` })
})

test('So sánh trực quan: hai phiên cùng luồng vào, chèn request, lưu, chạy lại trùng', async ({ page }) => {
  test.setTimeout(180_000)
  await page.goto('/comparison?tab=visual')
  await page.getByRole('button', { name: 'Oracle ↔ Estimated' }).click()
  const diagrams = page.getByRole('img', { name: 'Sơ đồ định tuyến yêu cầu' })
  await expect(diagrams).toHaveCount(2, { timeout: 30_000 })
  const left = await diagrams.nth(0).boundingBox()
  const right = await diagrams.nth(1).boundingBox()
  expect(right?.y).toBe(left?.y)
  expect(right!.x).toBeGreaterThan(left!.x)

  await page.setViewportSize({ width: 1024, height: 768 })
  await expect(diagrams.nth(1)).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(1024)
  expect((await diagrams.nth(1).boundingBox())!.y).toBeGreaterThan((await diagrams.nth(0).boundingBox())!.y)
  await page.setViewportSize({ width: 1440, height: 1000 })
  await page.getByRole('combobox', { name: 'Tốc độ hiển thị' }).selectOption('50')
  await page.getByRole('button', { name: 'Chạy', exact: true }).click()
  await page.waitForTimeout(2000)
  await page.getByRole('button', { name: 'Tạo tải đột biến (20)' }).click()
  const injected = page.getByRole('button', { name: 'Xem quyết định cho yêu cầu 10000000', exact: true })
  await expect(injected).toHaveCount(2)
  await page.getByRole('button', { name: 'Tạm dừng' }).click()
  await page.screenshot({ path: `${SHOTS}/comparison-visual.png`, fullPage: true })
  await page.getByRole('button', { name: 'Chạy đến hết' }).click()
  await expect(page.locator('progress + div').filter({ hasText: /Đã hoàn tất.*Thời lượng đầu vào.*Thời gian mô phỏng/ })).toBeVisible({ timeout: 60_000 })
  await expect(page.getByText('Chỉ số hai bên', { exact: false })).toBeVisible()
  await page.getByRole('button', { name: 'Lưu vào Lịch sử' }).click()
  const saved = page.getByRole('link', { name: /Đã lưu #\d+/ })
  await expect(saved).toBeVisible({ timeout: 20_000 })
  await saved.click()
  await expect(page.getByText('So sánh trực quan ·', { exact: false })).toBeVisible()
  await expect(page.getByRole('heading', { name: /Lịch can thiệp/ })).toBeVisible()
  await page.getByRole('button', { name: 'Chạy lại' }).click()
  await expect(page.getByText('Trùng tuyệt đối với lượt gốc', { exact: false })).toBeVisible({ timeout: 90_000 })
  await page.screenshot({ path: `${SHOTS}/history-rerun.png`, fullPage: true })
})

test('Lịch sử: danh sách, so sánh hai lượt, bản in', async ({ page }) => {
  await page.goto('/history')
  await expect(page.locator('table tbody tr').first()).toBeVisible({ timeout: 20_000 })
  const boxes = page.locator('table tbody input[type=checkbox]:not([disabled])')
  await boxes.nth(0).check()
  await boxes.nth(1).check()
  await page.getByRole('button', { name: 'So sánh hai lượt' }).click()
  await expect(page.getByText(/So sánh lượt #\d+ và #\d+/)).toBeVisible()
  await page.screenshot({ path: `${SHOTS}/history.png`, fullPage: true })
  const title = page.getByRole('region', { name: 'Danh sách lượt chạy' })
    .getByRole('link', { name: /Azure 2019 · Ngày \d{2}/ }).first()
  await expect(title).toContainText(/Azure 2019 · Ngày \d{2}/)
  await expect(title).not.toContainText(/2019-d\d{2}-/)
  const href = await title.getAttribute('href')

  // xuất CSV tổng hợp từ trang chi tiết
  await page.goto(href!)
  await expect(page.getByRole('region', { name: 'Cấu hình từng lượt' })).toContainText(/2019-d\d{2}-/)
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

test('Màn hình hẹp: truy cập đủ năm trang và cuộn bảng trong vùng riêng', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/')
  await page.getByRole('link', { name: 'Mở mô phỏng' }).click()
  await expect(page.getByRole('img', { name: 'Sơ đồ định tuyến yêu cầu' })).toBeVisible()
  await page.getByRole('button', { name: 'Từng bước' }).click()
  await page.getByRole('button', { name: 'Xem quyết định cho yêu cầu 0', exact: true }).press('Enter')
  await expect(page.getByRole('heading', { name: 'Chi tiết định tuyến · Yêu cầu #0' })).toBeFocused()
  await page.getByRole('button', { name: 'Đóng', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Xem quyết định cho yêu cầu 0', exact: true })).toBeFocused()
  await page.getByRole('button', { name: 'Xem quyết định cho yêu cầu 0', exact: true }).press('Enter')
  const region = page.getByRole('region', { name: 'Quan sát và rủi ro theo máy chủ' })
  expect(await region.evaluate((node) => node.scrollWidth > node.clientWidth)).toBe(true)
  await page.screenshot({ path: `${SHOTS}/simulation-mobile.png`, fullPage: true })

  const expectNoPageOverflow = async () => expect(await page.evaluate(() =>
    document.documentElement.scrollWidth
  )).toBe(390)
  await expectNoPageOverflow()
  const nav = page.getByRole('navigation', { name: 'Điều hướng chính' })
  for (const title of ['Tổng quan', 'So sánh', 'Thực nghiệm', 'Lịch sử']) {
    await nav.getByRole('link', { name: title, exact: true }).click()
    await expect(page.getByRole('heading', { name: title, exact: true })).toBeVisible()
    await expectNoPageOverflow()
  }
})
