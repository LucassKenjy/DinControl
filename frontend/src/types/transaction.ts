export type TransactionType = 'ENTRADA' | 'SAIDA'

/**
 * Mirrors the `Transac` table exactly as returned by the API
 * (GET/POST/PUT/DELETE /transactions). `data` is a single ISO timestamp
 * that carries both date and time — there is no separate description field
 * in the current data model.
 */
export interface Transaction {
  id: number
  tipo: TransactionType
  valor: number
  categoria: string
  data: string
  user_id: number
  /** Preenchidos quando a saída é uma parcela de uma compra parcelada. */
  parcelamento_id?: number | null
  numero_parcela?: number | null
  parcelamento_descricao?: string | null
  quantidade_parcelas?: number | null
}

export interface NewTransactionPayload {
  data: string
  tipo: TransactionType
  valor: number
  categoria: string
}
