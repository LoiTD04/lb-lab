/** Chuỗi giao diện tiếng Việt. Giữ nguyên thuật ngữ chuyên ngành (DDQN, Runtime Guard, SLO, P95...). */
export const vi = {
  appName: 'Adaptive Load Balancing Lab',
  appSub: 'Interactive Load Balancing Laboratory',
  nav: {
    dashboard: 'Tổng quan',
    simulation: 'Mô phỏng',
    comparison: 'So sánh',
    benchmark: 'Thực nghiệm',
    history: 'Lịch sử',
  },
  modes: {
    benchmark: 'Benchmark Replay',
    verified: 'Verified Simulation',
    interactive: 'Interactive Simulation',
  },
  modeHint: {
    benchmark: 'Kết quả đã lưu trong artifact của paper, không chạy thuật toán.',
    verified: 'Chạy simulator và checkpoint thật với cấu hình đúng giao thức, có đối chiếu số tham chiếu.',
    interactive: 'Cấu hình tùy chỉnh. Kết quả không đồng nghĩa với kết quả đã báo cáo trong paper.',
  },
  comingSoon: 'Chức năng đang được xây dựng',
  loading: 'Đang tải...',
  error: 'Không tải được dữ liệu',
} as const
