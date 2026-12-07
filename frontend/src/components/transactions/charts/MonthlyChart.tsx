import { useEffect, useRef } from 'react'
import type { ChartConfiguration } from 'chart.js'
import { Chart } from '../../../utils/chartSetup'
import type { Transaction } from '../../../types/transaction'
import { calcularLimiteMaximo, CORES_GRAFICO, opcoesBarras } from '../../../utils/chartOptions'
import { agruparPeriodosDoGrafico } from './chartPeriods'

function somarMovimentacao(transacoes: Transaction[], tipo: Transaction['tipo']): number {
  return transacoes.reduce((soma, transacao) => (
    transacao.tipo === tipo ? soma + (Number(transacao.valor) || 0) : soma
  ), 0)
}

interface MonthlyChartProps {
  transacoes: Transaction[]
  mes?: string
}

export function MonthlyChart({ transacoes, mes }: MonthlyChartProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const chartRef = useRef<Chart<'bar'> | null>(null)

  useEffect(() => {
    const canvas = canvasRef.current

    if (!canvas) {
      return
    }

    chartRef.current?.destroy()

    const periodos = agruparPeriodosDoGrafico(transacoes, mes)
    const entradas = periodos.map((periodo) => somarMovimentacao(periodo.transacoes, 'ENTRADA'))
    const saidas = periodos.map((periodo) => somarMovimentacao(periodo.transacoes, 'SAIDA'))
    const limiteMaximo = calcularLimiteMaximo([...entradas, ...saidas])

    const config: ChartConfiguration<'bar'> = {
      type: 'bar',
      data: {
        labels: periodos.map((periodo) => periodo.rotulo),
        datasets: [
          {
            label: 'Entrada',
            data: entradas,
            backgroundColor: CORES_GRAFICO.entrada,
            borderRadius: 5,
            maxBarThickness: 18,
          },
          {
            label: 'Saída',
            data: saidas,
            backgroundColor: CORES_GRAFICO.saida,
            borderRadius: 5,
            maxBarThickness: 18,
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
      id="graficoMensal"
      ref={canvasRef}
      role="img"
      aria-label={mes ? 'Gráfico de entradas e saídas por dia' : 'Gráfico de entradas e saídas por mês, no histórico geral'}
    />
  )
}
