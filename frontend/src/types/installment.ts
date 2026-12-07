/** Uma compra parcelada, como devolvida por GET/POST /installments. */
export interface Installment {
  id: number
  descricao: string
  categoria: string
  valor_total: number | string
  quantidade_parcelas: number
  data_primeira_parcela: string
  created_at: string
}

export interface NewInstallmentPayload {
  descricao: string
  categoria: string
  valor_total: number
  quantidade_parcelas: number
  data_primeira_parcela: string
}
