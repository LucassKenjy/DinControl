export type TransactionType = 'ENTRADA' | 'SAIDA'

/** De qual saldo a transação faz parte. */
export type Carteira = 'DINHEIRO' | 'VA_VR' | 'TRANSPORTE'

export const CARTEIRAS: { value: Carteira; label: string; curto: string }[] = [
  { value: 'DINHEIRO', label: 'Conta / dinheiro', curto: 'Conta' },
  { value: 'VA_VR', label: 'VA / VR (alimentação e refeição)', curto: 'VA / VR' },
  { value: 'TRANSPORTE', label: 'Vale-transporte / combustível', curto: 'Vale-combustível' },
]

export function nomeCarteira(carteira: Carteira | null | undefined): string {
  return CARTEIRAS.find((opcao) => opcao.value === carteira)?.curto ?? 'Conta'
}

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
  /** Ausente em respostas antigas: tratado como DINHEIRO. */
  carteira?: Carteira
  data: string
  user_id: number
  /** Preenchidos quando a saída é uma parcela de uma compra parcelada. */
  parcelamento_id?: number | null
  numero_parcela?: number | null
  parcelamento_descricao?: string | null
  quantidade_parcelas?: number | null
  /** Preenchido quando a entrada foi criada por uma entrada automática. */
  entrada_automatica_id?: number | null
  entrada_automatica_descricao?: string | null
}

export interface NewTransactionPayload {
  data: string
  tipo: TransactionType
  valor: number
  categoria: string
  carteira: Carteira
}
