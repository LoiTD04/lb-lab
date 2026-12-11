/** Chuỗi giao diện tiếng Việt. Giữ nguyên thuật ngữ chuyên ngành (DDQN, Runtime Guard, SLO, P95...). */
export const vi = {
  appName: 'Adaptive Load Balancing Lab',
  nav: {
    dashboard: 'Tổng quan',
    simulation: 'Mô phỏng',
    comparison: 'So sánh',
    benchmark: 'Thực nghiệm',
    history: 'Lịch sử',
  },
  modes: {
    benchmark: 'Xem kết quả nghiên cứu',
    verified: 'Mô phỏng kiểm chứng',
    interactive: 'Mô phỏng tương tác',
  },
  modeHint: {
    benchmark: 'Benchmark Replay · Đọc kết quả đã lưu của bài báo.',
    verified: 'Verified Simulation · Chạy mô phỏng với cấu hình kiểm chứng và đối chiếu khi có số tham chiếu phù hợp.',
    interactive: 'Interactive Simulation · Chạy mô phỏng với cấu hình tùy chỉnh.',
  },
  comingSoon: 'Chức năng đang được xây dựng',
  loading: 'Đang tải...',
  error: 'Không tải được dữ liệu',
} as const
