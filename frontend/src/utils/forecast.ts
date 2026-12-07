import type { Transaction } from '../types/transaction'
import type { RecurringIncome } from '../types/recurringIncome'

/**
 * Previsão de um mês para o saldo em conta: entradas automáticas
 * programadas + transações já lançadas naquele mês (parcelas,
 * principalmente). Só considera a conta (carteira DINHEIRO), igual
 * ao "Saldo em conta" do dashboard.
 */

export interface ItemPrevisao {
  /** AAAA-MM-DD */
  dia: string
  descricao: string
  valor: number
  tipo: 'ENTRADA' | 'SAIDA'
  origem: 'automatica' | 'parcela' | 'lancada'
}

export interface Previsao {
  /** AAAA-MM */
  mes: string
  entradas: number
  saidas: number
  /** Parte das saídas que são parcelas de compras parceladas. */
  parcelas: number
  quantidadeParcelas: number
  saldo: number
  itens: ItemPrevisao[]
}

function doisDigitos(numero: number): string {
  return String(numero).padStart(2, '0')
}

/** Dia local (AAAA-MM-DD) de uma data ISO, como o resto do app agrupa. */
function diaLocal(dataIso: string): string {
  const data = new Date(dataIso)
  return `${data.getFullYear()}-${doisDigitos(data.getMonth() + 1)}-${doisDigitos(data.getDate())}`
}

/** "2026-12" → "2027-01" */
export function mesSeguinte(mes: string): string {
  const ano = Number(mes.slice(0, 4))
  const numero = Number(mes.slice(5, 7))

  return numero === 12 ? `${ano + 1}-01` : `${ano}-${doisDigitos(numero + 1)}`
}

/**
 * Dias (AAAA-MM-DD) em que a regra cai no mês, a partir da data de
 * início. Mensal: dias 29–31 viram o último dia em meses curtos.
 */
export function diasDaRegraNoMes(regra: RecurringIncome, mes: string): string[] {
  if (!regra.ativa) {
    return []
  }

  const ano = Number(mes.slice(0, 4))
  const numero = Number(mes.slice(5, 7))
  const ultimoDia = new Date(Date.UTC(ano, numero, 0)).getUTCDate()
  const dias: string[] = []

  if (regra.frequencia === 'MENSAL') {
    dias.push(`${mes}-${doisDigitos(Math.min(Number(regra.dia), ultimoDia))}`)
  } else {
    for (let d = 1; d <= ultimoDia; d++) {
      if (new Date(Date.UTC(ano, numero - 1, d)).getUTCDay() === Number(regra.dia)) {
        dias.push(`${mes}-${doisDigitos(d)}`)
      }
    }
  }

  return dias.filter((dia) => dia >= regra.data_inicio)
}

export function calcularPrevisao(transacoes: Transaction[], regras: RecurringIncome[], mes: string): Previsao {
  const itens: ItemPrevisao[] = []
  // Entradas automáticas que já viraram transação nesse mês não contam duas vezes
  const jaCriadas = new Set<string>()

  transacoes.forEach((transacao) => {
    const carteira = transacao.carteira ?? 'DINHEIRO'
    const dia = diaLocal(transacao.data)

    if (carteira !== 'DINHEIRO' || dia.slice(0, 7) !== mes) {
      return
    }

    if (transacao.entrada_automatica_id) {
      jaCriadas.add(`${transacao.entrada_automatica_id}:${dia}`)
    }

    const parcela = Boolean(transacao.parcelamento_id)

    itens.push({
      dia,
      descricao: parcela && transacao.parcelamento_descricao
        ? `${transacao.parcelamento_descricao} (${transacao.numero_parcela}/${transacao.quantidade_parcelas})`
        : transacao.entrada_automatica_descricao || transacao.categoria,
      valor: Number(transacao.valor) || 0,
      tipo: transacao.tipo,
      origem: parcela ? 'parcela' : transacao.entrada_automatica_id ? 'automatica' : 'lancada',
    })
  })

  regras.forEach((regra) => {
    if (regra.carteira !== 'DINHEIRO') {
      return
    }

    diasDaRegraNoMes(regra, mes).forEach((dia) => {
      if (jaCriadas.has(`${regra.id}:${dia}`)) {
        return
      }

      itens.push({
        dia,
        descricao: regra.descricao,
        valor: Number(regra.valor) || 0,
        tipo: 'ENTRADA',
        origem: 'automatica',
      })
    })
  })

  itens.sort((a, b) => a.dia.localeCompare(b.dia) || a.descricao.localeCompare(b.descricao))

  const soma = (lista: ItemPrevisao[]) => Math.round(lista.reduce((total, item) => total + item.valor, 0) * 100) / 100
  const entradas = soma(itens.filter((item) => item.tipo === 'ENTRADA'))
  const saidas = soma(itens.filter((item) => item.tipo === 'SAIDA'))
  const listaParcelas = itens.filter((item) => item.origem === 'parcela')

  return {
    mes,
    entradas,
    saidas,
    parcelas: soma(listaParcelas),
    quantidadeParcelas: listaParcelas.length,
    saldo: Math.round((entradas - saidas) * 100) / 100,
    itens,
  }
}
