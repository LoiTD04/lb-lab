import { Route, Routes } from 'react-router-dom'
import { Layout } from './components/Layout'
import { BenchmarkPage } from './pages/BenchmarkPage'
import { ComparisonPage, HistoryPage } from './pages/placeholders'
import { DashboardPage } from './pages/dashboard/DashboardPage'
import { SimulationPage } from './pages/simulation/SimulationPage'

export default function App() {
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<DashboardPage />} />
        <Route path="simulation" element={<SimulationPage />} />
        <Route path="comparison" element={<ComparisonPage />} />
        <Route path="benchmark" element={<BenchmarkPage />} />
        <Route path="history" element={<HistoryPage />} />
      </Route>
    </Routes>
  )
}
