import { useEffect, useRef } from 'react'
import type { ChartConfiguration } from 'chart.js'
import { Chart } from '../../../utils/chartSetup'
import type { Transaction } from '../../../types/transaction'
import { normalizarTexto } from '../../../utils/formatters'
import { calcularLimiteMaximo, CORES_GRAFICO, opcoesBarras } from '../../../utils/chartOptions'
import { agruparPeriodosDoGrafico } from './chartPeriods'

interface InvestmentChartProps {
  transacoes: Transaction[]
  mes?: string
}

export function InvestmentChart({ transacoes, mes }: InvestmentChartProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const chartRef = useRef<Chart<'bar'> | null>(null)

  useEffect(() => {
    const canvas = canvasRef.current

    if (!canvas) {
      return
    }

    chartRef.current?.destroy()

    const aportes = transacoes.filter((transacao) => normalizarTexto(transacao.categoria) === 'investimento')
    const periodos = agruparPeriodosDoGrafico(aportes, mes)
    const investimentos = periodos.map((periodo) => periodo.transacoes.reduce(
      (soma, transacao) => soma + (Number(transacao.valor) || 0), 0,
    ))
    const limiteMaximo = calcularLimiteMaximo(investimentos)

    const config: ChartConfiguration<'bar'> = {
      type: 'bar',
      data: {
        labels: periodos.map((periodo) => periodo.rotulo),
        datasets: [
          {
            label: 'Investimento',
            data: investimentos,
            backgroundColor: CORES_GRAFICO.investimento,
            hoverBackgroundColor: '#a9b5ff',
            borderRadius: 5,
            maxBarThickness: 28,
          },
        ],
      },
      options: opcoesBarras(limiteMaximo),
    }

    chartRef.current = new Chart(canvas, config)

    return () => {
      chartRef.current?.destroy()
      chartRef.current = null
    }
  }, [transacoes, mes])

  return (
    <canvas
      id="graficoInvestimento"
      ref={canvasRef}
      role="img"
      aria-label={mes ? 'Gráfico de investimentos por dia' : 'Gráfico de investimentos por mês, no histórico geral'}
    />
  )
}
