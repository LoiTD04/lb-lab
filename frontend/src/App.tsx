import { Route, Routes } from 'react-router-dom'
import { Layout } from './components/Layout'
import { BenchmarkPage } from './pages/BenchmarkPage'
import { ComparisonPage } from './pages/comparison/ComparisonPage'
import { DashboardPage } from './pages/dashboard/DashboardPage'
import { HistoryDetail } from './pages/history/HistoryDetail'
import { HistoryPage } from './pages/history/HistoryPage'
import { PrintPage } from './pages/history/PrintPage'
import { SimulationPage } from './pages/simulation/SimulationPage'

export default function App() {
  return (
    <Routes>
      <Route path="history/:id/print" element={<PrintPage />} />
      <Route element={<Layout />}>
        <Route index element={<DashboardPage />} />
        <Route path="simulation" element={<SimulationPage />} />
        <Route path="comparison" element={<ComparisonPage />} />
        <Route path="benchmark" element={<BenchmarkPage />} />
        <Route path="history" element={<HistoryPage />} />
        <Route path="history/:id" element={<HistoryDetail />} />
      </Route>
    </Routes>
  )
}
