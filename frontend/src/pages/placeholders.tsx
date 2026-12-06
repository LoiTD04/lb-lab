import { ComingSoon, PageHeader } from '../components/ui'

export function ComparisonPage() {
  return (
    <div>
      <PageHeader title="So sánh" subtitle="So sánh các thuật toán trên cùng chuỗi request" />
      <div className="p-8">
        <ComingSoon
          milestone="M4"
          items={[
            'Fast Comparison: chạy nhiều thuật toán, trả kết quả tổng hợp',
            'Visual Comparison: chia đôi màn hình, hai thuật toán xử lý cùng chuỗi request',
            'Oracle ↔ Estimated, trước/sau fine-tune, OO/OE/EO/EE, phân tích Guard override',
          ]}
        />
      </div>
    </div>
  )
}

export function HistoryPage() {
  return (
    <div>
      <PageHeader title="Lịch sử" subtitle="Các lần chạy thí nghiệm" />
      <div className="p-8">
        <ComingSoon
          milestone="M4"
          items={['Danh sách thí nghiệm, xem lại cấu hình và kết quả', 'So sánh hai lần chạy, chạy lại', 'Xuất CSV / PDF']}
        />
      </div>
    </div>
  )
}
