/**
 * Chụp ảnh giao diện cho Chương 5 (không thuộc bộ E2E thường).
 * Chạy: npx playwright test --config playwright.shots.config.ts
 * Ảnh ghi vào docs/chuong5/anh/.
 */
import { expect, test, type APIRequestContext, type Page } from '@playwright/test'

const OUT = '../docs/chuong5/anh'
const API = process.env.LAB_API_URL ?? 'http://localhost:8000'
const D08 = '2019-d08-10675309'

/** Nội dung cuộn trong <main>: nới khung nhìn bằng chiều cao nội dung rồi chụp. */
async function shot(page: Page, name: string) {
  await page.waitForTimeout(600)
  const h = await page.evaluate(() => {
    const m = document.querySelector('main')
    return Math.max(document.body.scrollHeight, m ? m.scrollHeight + m.getBoundingClientRect().top : 0)
  })
  await page.setViewportSize({ width: 1440, height: Math.min(Math.max(900, Math.ceil(h)), 6000) })
  await page.waitForTimeout(800)
  await page.screenshot({ path: `${OUT}/${name}.png` })
  await page.setViewportSize({ width: 1440, height: 900 })
}

async function waitDone(request: APIRequestContext, id: number) {
  await expect
    .poll(async () => (await (await request.get(`${API}/api/experiments/${id}`)).json()).status, { timeout: 240_000 })
    .toBe('done')
}

test.describe.configure({ mode: 'serial' })
test.setTimeout(300_000)

test('02 Mô phỏng', async ({ page }) => {
  await page.goto('/simulation')
  await expect(page.getByText('Bộ cân bằng tải')).toBeVisible({ timeout: 30_000 })
  await page.getByRole('combobox', { name: 'Tốc độ hiển thị' }).selectOption('50')
  await page.getByRole('button', { name: 'Chạy', exact: true }).click()
  await page.waitForTimeout(6000)
  await page.getByRole('button', { name: 'Tạm dừng' }).click()
  await shot(page, '02a-mo-phong')
  await page.getByRole('button', { name: 'Gửi yêu cầu nặng' }).click()
  await page.getByRole('button', { name: 'Từng bước' }).click()
  const row = page.locator('table tbody tr').filter({ hasText: '+10000000' })
  await row.getByRole('button', { name: /Xem quyết định/ }).click()
  await expect(page.getByText('Chi tiết định tuyến · Yêu cầu #10000000')).toBeVisible()
  await shot(page, '02b-decision-inspector')

  // giữ phiên mở để trang Tổng quan có dữ liệu
  await page.goto('/')
  await expect(page.getByText('Máy chủ A')).toBeVisible({ timeout: 10_000 })
  await shot(page, '01-tong-quan')
})

test('03 So sánh', async ({ page }) => {
  // tạo qua giao diện để nhãn arm và trình soạn cấu hình khớp với kết quả
  await page.goto('/comparison?tab=fast')
  await page.getByRole('button', { name: 'Guard đổi tuyến' }).click()
  await page.getByLabel('Độ dài (phút)').selectOption({ label: 'Đến hết' })
  await page.getByRole('button', { name: 'Chạy so sánh' }).click()
  await expect(page.getByText('Phân tích Guard đổi tuyến')).toBeVisible({ timeout: 280_000 })
  await shot(page, '03a-so-sanh-nhanh')

  await page.goto('/comparison?tab=visual')
  await page.getByRole('button', { name: 'Guard đổi tuyến' }).click()
  await expect(page.locator('svg text').filter({ hasText: 'Bộ cân bằng tải' })).toHaveCount(2, { timeout: 30_000 })
  await page.getByRole('combobox', { name: 'Tốc độ hiển thị' }).selectOption('50')
  await page.getByRole('button', { name: 'Chạy', exact: true }).click()
  await page.waitForTimeout(4000)
  await page.getByRole('button', { name: 'Tạo tải đột biến (20)' }).click()
  await page.waitForTimeout(3000)
  await page.getByRole('button', { name: 'Tạm dừng' }).click()
  await shot(page, '03b-so-sanh-truc-quan')
})

test('04 Thực nghiệm', async ({ page, request }) => {
  await page.goto('/benchmark')
  await expect(page.getByText('Bảng tổng hợp', { exact: false })).toBeVisible({ timeout: 30_000 })
  await shot(page, '04a-benchmark-explorer')

  const v = await request.post(`${API}/api/verified/runs`, {
    data: { policy: 'Fixed-DDQN+Guard', family: 'oracle_l2', seed: 42, router: 'O', guard: 'O', workload_key: D08 },
  })
  expect(v.status()).toBe(202)
  const { id } = await v.json()
  await waitDone(request, id)
  await page.goto(`/benchmark?tab=verified&run=${id}`)
  await expect(page.getByText('Trùng tuyệt đối với kernel gốc', { exact: false })).toBeVisible({ timeout: 30_000 })
  await shot(page, '04b-verified-simulation')

  await page.goto('/benchmark?tab=resources')
  await expect(page.getByRole('heading', { name: 'Ma trận tương thích' })).toBeVisible({ timeout: 30_000 })
  await shot(page, '04c-tai-nguyen')
})

test('05 Lịch sử', async ({ page, request }) => {
  await page.goto('/history')
  await expect(page.locator('table tbody tr').first()).toBeVisible({ timeout: 20_000 })
  await shot(page, '05a-lich-su')

  const list = await (await request.get(`${API}/api/experiments`)).json()
  const rerun = list.find((e: { title?: string; kind: string }) => e.kind === 'visual' && e.title?.startsWith('Chạy lại'))
  await page.goto(`/history/${rerun.id}`)
  await expect(page.getByText('Trùng tuyệt đối với lượt gốc', { exact: false })).toBeVisible({ timeout: 20_000 })
  await shot(page, '05b-chi-tiet-chay-lai')

  const boxes = page.locator('table tbody input[type=checkbox]:not([disabled])')
  await page.goto('/history')
  await boxes.nth(0).check()
  await boxes.nth(1).check()
  await page.getByRole('button', { name: 'So sánh hai lượt' }).click()
  await expect(page.getByText(/So sánh lượt #\d+ và #\d+/)).toBeVisible()
  await shot(page, '05c-so-sanh-hai-luot')

  await page.goto(`/history/${rerun.id}/print`)
  await expect(page.getByRole('heading', { name: 'Kết quả' })).toBeVisible({ timeout: 20_000 })
  await page.screenshot({ path: `${OUT}/05d-ban-in.png`, fullPage: true })
})
