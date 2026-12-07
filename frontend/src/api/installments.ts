import { apiRequest } from './client'
import type { Installment, NewInstallmentPayload } from '../types/installment'

export function buscarParcelamentos() {
  return apiRequest<Installment[]>('/installments')
}

export function cadastrarParcelamento(payload: NewInstallmentPayload) {
  return apiRequest<{ mensagem: string; parcelamento: Installment }>('/installments', {
    method: 'POST',
    body: payload,
  })
}

export function excluirParcelamento(id: number) {
  return apiRequest<{ mensagem: string }>(`/installments/${id}`, { method: 'DELETE' })
}
