import { ComingSoon, ModeBadge, PageHeader } from '../components/ui'

export function DashboardPage() {
  return (
    <div>
      <PageHeader title="Tổng quan" subtitle="Trạng thái bộ cân bằng tải, ba máy chủ mô phỏng và các thí nghiệm gần đây" />
      <div className="p-8">
        <ComingSoon
          milestone="M3"
          items={[
            'Worker, hàng đợi, lượng việc còn lại, năng lực xử lý và số request của từng máy chủ mô phỏng',
            'Mean latency, P95, P99, tỉ lệ vi phạm deadline so với ngưỡng 0,5%, Guard override rate',
            'Thí nghiệm gần đây',
          ]}
        />
      </div>
    </div>
  )
}

export function SimulationPage() {
  return (
    <div>
      <PageHeader
        title="Mô phỏng"
        subtitle="Quan sát trực tiếp quá trình định tuyến request"
        right={<ModeBadge mode="verified" />}
      />
      <div className="p-8">
        <ComingSoon
          milestone="M3"
          items={[
            'Chọn thuật toán, chế độ quan sát, workload, checkpoint và seed',
            'Chạy / Tạm dừng / Từng bước / Reset, tốc độ hiển thị, cường độ tải',
            'Gửi request nhẹ / vừa / nặng / burst, hoặc chọn hàm cụ thể',
            'Animation request đi từ nguồn đến Load Balancer rồi đến máy chủ',
            'Decision Inspector: Q-value, rủi ro trễ hạn, Guard override',
          ]}
        />
      </div>
    </div>
  )
}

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
