import { apiRequest } from './client'
import type { NewRecurringIncomePayload, RecurringIncome } from '../types/recurringIncome'

export function buscarEntradasAutomaticas() {
  return apiRequest<RecurringIncome[]>('/recurring-incomes')
}

export function cadastrarEntradaAutomatica(payload: NewRecurringIncomePayload) {
  return apiRequest<{ mensagem: string; entradaAutomatica: RecurringIncome }>('/recurring-incomes', {
    method: 'POST',
    body: payload,
  })
}

export function alterarEntradaAutomatica(id: number, ativa: boolean) {
  return apiRequest<{ mensagem: string; entradaAutomatica: RecurringIncome }>(`/recurring-incomes/${id}`, {
    method: 'PATCH',
    body: { ativa },
  })
}

export function excluirEntradaAutomatica(id: number) {
  return apiRequest<{ mensagem: string }>(`/recurring-incomes/${id}`, { method: 'DELETE' })
}

export function atualizarEntradaAutomatica(id: number, payload: NewRecurringIncomePayload) {
  return apiRequest<{ mensagem: string; entradaAutomatica: RecurringIncome }>(`/recurring-incomes/${id}`, {
    method: 'PUT',
    body: payload,
  })
}
