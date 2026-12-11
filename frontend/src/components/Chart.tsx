import { BarChart, LineChart, ScatterChart } from 'echarts/charts'
import { GridComponent, LegendComponent, MarkLineComponent, TooltipComponent } from 'echarts/components'
import * as echarts from 'echarts/core'
import { SVGRenderer } from 'echarts/renderers'
import { useEffect, useRef } from 'react'

echarts.use([BarChart, LineChart, ScatterChart, GridComponent, LegendComponent, MarkLineComponent, TooltipComponent, SVGRenderer])

/** Bọc ECharts: tạo một lần, cập nhật option khi dữ liệu đổi, tự co giãn theo khung. */
export function Chart({ option, height = 320, downloadFilename }: {
  option: echarts.EChartsCoreOption
  height?: number
  downloadFilename?: string
}) {
  const ref = useRef<HTMLDivElement>(null)
  const chart = useRef<echarts.ECharts | null>(null)

  useEffect(() => {
    if (!ref.current) return
    chart.current = echarts.init(ref.current, undefined, { renderer: 'svg' })
    const ro = new ResizeObserver(() => chart.current?.resize())
    ro.observe(ref.current)
    return () => {
      ro.disconnect()
      chart.current?.dispose()
      chart.current = null
    }
  }, [])

  useEffect(() => {
    chart.current?.setOption(option, true)
  }, [option])

  function downloadChart() {
    const url = chart.current?.getDataURL({ type: 'svg' })
    if (!url || !downloadFilename) return
    const link = document.createElement('a')
    link.href = url
    link.download = downloadFilename
    link.click()
  }

  return (
    <>
      {downloadFilename && (
        <div className="mb-2 flex justify-end">
          <button
            type="button"
            onClick={downloadChart}
            className="rounded-md border border-line px-3 py-1.5 text-sm font-medium text-brand hover:border-brand"
          >
            Tải biểu đồ (SVG)
          </button>
        </div>
      )}
      <div ref={ref} style={{ height }} className="w-full" />
    </>
  )
}

/** Trục và lưới mờ, chữ dùng màu chữ hệ thống. */
export const AXIS = {
  axisLine: { lineStyle: { color: '#cbd5e1' } },
  axisTick: { show: false },
  axisLabel: { color: '#64748b', fontSize: 11 },
  splitLine: { lineStyle: { color: '#eef2f7' } },
}
