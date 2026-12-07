import type { Carteira } from './transaction'

export type Frequencia = 'MENSAL' | 'SEMANAL'

/** Uma entrada automática, como devolvida por GET/POST /recurring-incomes. */
export interface RecurringIncome {
  id: number
  descricao: string
  categoria: string
  carteira: Carteira
  valor: number | string
  frequencia: Frequencia
  /** MENSAL: dia do mês (1–31). SEMANAL: dia da semana (0 = domingo). */
  dia: number
  /** AAAA-MM-DD */
  data_inicio: string
  ativa: boolean
  created_at: string
  /** Próximo dia programado (AAAA-MM-DD); null quando pausada. */
  proxima: string | null
}

export interface NewRecurringIncomePayload {
  descricao: string
  categoria: string
  carteira: Carteira
  valor: number
  frequencia: Frequencia
  dia: number
  data_inicio: string
}

export const DIAS_SEMANA = ['domingo', 'segunda-feira', 'terça-feira', 'quarta-feira', 'quinta-feira', 'sexta-feira', 'sábado']

/** "Todo dia 5", "Toda segunda-feira" */
export function descreverFrequencia(frequencia: Frequencia, dia: number): string {
  if (frequencia === 'SEMANAL') {
    const nome = DIAS_SEMANA[dia] ?? ''
    // sábado e domingo são masculinos
    return `${dia === 0 || dia === 6 ? 'Todo' : 'Toda'} ${nome}`
  }

  return dia >= 29 ? `Todo dia ${dia} (ou o último dia do mês)` : `Todo dia ${dia}`
}

/** AAAA-MM-DD → 05/12/2026 */
export function formatarDia(dia: string): string {
  const [ano, mes, d] = dia.split('-')
  return `${d}/${mes}/${ano}`
}
