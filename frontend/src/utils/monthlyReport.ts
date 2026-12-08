import type { Carteira, Transaction } from '../types/transaction'

/**
 * Relatório de um mês (AAAA-MM) a partir das transações do usuário.
 * Cálculo puro, sem React, para poder ser testado
 * (tests/monthly-report.cjs).
 */

export interface LinhaCategoria {
  categoria: string
  valor: number
  quantidade: number
  /** Parte do total do tipo, de 0 a 100. */
  porcentagem: number
}

export interface TotaisMes {
  entradas: number
  saidas: number
  saldo: number
}

export interface RelatorioMensal {
  mes: string
  totais: TotaisMes
  /** Mesmo cálculo para o mês anterior, para comparar. */
  anterior: TotaisMes
  porCarteira: Record<Carteira, TotaisMes>
  entradasPorCategoria: LinhaCategoria[]
  saidasPorCategoria: LinhaCategoria[]
  parcelas: { valor: number; quantidade: number }
  automaticas: { valor: number; quantidade: number }
  maiorSaida: Transaction | null
  /** Saídas divididas pelos dias do mês (até hoje, no mês atual). */
  mediaDiariaSaidas: number
  diasConsiderados: number
  quantidade: number
  /** Transações do mês, da mais antiga para a mais recente. */
  transacoes: Transaction[]
}

const CARTEIRAS: Carteira[] = ['DINHEIRO', 'VA_VR', 'TRANSPORTE']

function doisDigitos(numero: number): string {
  return String(numero).padStart(2, '0')
}

/** Mês local (AAAA-MM) da transação, como o resto do app agrupa. */
function mesLocal(data: string | Date): string {
  const d = new Date(data)
  return `${d.getFullYear()}-${doisDigitos(d.getMonth() + 1)}`
}

function arredondar(valor: number): number {
  return Math.round(valor * 100) / 100
}

/** "2026-01" → "2025-12" */
export function mesAnterior(mes: string): string {
  const ano = Number(mes.slice(0, 4))
  const numero = Number(mes.slice(5, 7))

  return numero === 1 ? `${ano - 1}-12` : `${ano}-${doisDigitos(numero - 1)}`
}

/** Variação em % de um valor para outro; null quando não há base. */
export function variacao(atual: number, anterior: number): number | null {
  if (!anterior) {
    return null
  }

  return Math.round(((atual - anterior) / Math.abs(anterior)) * 1000) / 10
}

function totais(transacoes: Transaction[]): TotaisMes {
  let entradas = 0
  let saidas = 0

  transacoes.forEach((transacao) => {
    const valor = Number(transacao.valor) || 0

    if (transacao.tipo === 'ENTRADA') entradas += valor
    if (transacao.tipo === 'SAIDA') saidas += valor
  })

  return { entradas: arredondar(entradas), saidas: arredondar(saidas), saldo: arredondar(entradas - saidas) }
}

function porCategoria(transacoes: Transaction[]): LinhaCategoria[] {
  const grupos = new Map<string, { valor: number; quantidade: number }>()

  transacoes.forEach((transacao) => {
    const categoria = transacao.categoria || 'Outros'
    const grupo = grupos.get(categoria) ?? { valor: 0, quantidade: 0 }
    grupo.valor += Number(transacao.valor) || 0
    grupo.quantidade += 1
    grupos.set(categoria, grupo)
  })

  const total = [...grupos.values()].reduce((soma, grupo) => soma + grupo.valor, 0)

  return [...grupos.entries()]
    .map(([categoria, grupo]) => ({
      categoria,
      valor: arredondar(grupo.valor),
      quantidade: grupo.quantidade,
      porcentagem: total ? Math.round((grupo.valor / total) * 1000) / 10 : 0,
    }))
    .sort((a, b) => b.valor - a.valor || a.categoria.localeCompare(b.categoria))
}

/**
 * Dias usados na média diária: no mês atual, até hoje; em meses
 * passados ou futuros, o mês inteiro.
 */
function diasDoPeriodo(mes: string, hoje: Date): number {
  const ano = Number(mes.slice(0, 4))
  const numero = Number(mes.slice(5, 7))
  const diasNoMes = new Date(ano, numero, 0).getDate()

  return mes === mesLocal(hoje) ? hoje.getDate() : diasNoMes
}

export function gerarRelatorioMensal(transacoes: Transaction[], mes: string, hoje: Date = new Date()): RelatorioMensal {
  const doMes = transacoes
    .filter((transacao) => mesLocal(transacao.data) === mes)
    .sort((a, b) => new Date(a.data).getTime() - new Date(b.data).getTime() || a.id - b.id)
  const doAnterior = transacoes.filter((transacao) => mesLocal(transacao.data) === mesAnterior(mes))

  const entradas = doMes.filter((transacao) => transacao.tipo === 'ENTRADA')
  const saidas = doMes.filter((transacao) => transacao.tipo === 'SAIDA')

  const porCarteira = Object.fromEntries(
    CARTEIRAS.map((carteira) => [
      carteira,
      totais(doMes.filter((transacao) => (transacao.carteira ?? 'DINHEIRO') === carteira)),
    ]),
  ) as Record<Carteira, TotaisMes>

  const parcelas = saidas.filter((transacao) => transacao.parcelamento_id)
  const automaticas = entradas.filter((transacao) => transacao.entrada_automatica_id)
  const soma = (lista: Transaction[]) => arredondar(lista.reduce((total, t) => total + (Number(t.valor) || 0), 0))

  const maiorSaida = saidas.reduce<Transaction | null>(
    (maior, transacao) => (!maior || Number(transacao.valor) > Number(maior.valor) ? transacao : maior),
    null,
  )

  const totaisMes = totais(doMes)
  const dias = diasDoPeriodo(mes, hoje)

  return {
    mes,
    totais: totaisMes,
    anterior: totais(doAnterior),
    porCarteira,
    entradasPorCategoria: porCategoria(entradas),
    saidasPorCategoria: porCategoria(saidas),
    parcelas: { valor: soma(parcelas), quantidade: parcelas.length },
    automaticas: { valor: soma(automaticas), quantidade: automaticas.length },
    maiorSaida,
    mediaDiariaSaidas: dias ? arredondar(totaisMes.saidas / dias) : 0,
    diasConsiderados: dias,
    quantidade: doMes.length,
    transacoes: doMes,
  }
}
