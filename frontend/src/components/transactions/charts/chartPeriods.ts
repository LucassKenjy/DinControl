import type { Transaction } from '../../../types/transaction'
import { chaveData } from '../../../utils/formatters'

const formatoMes = new Intl.DateTimeFormat('pt-BR', { month: 'short', year: 'numeric' })

export function agruparPeriodosDoGrafico(transacoes: Transaction[], mes?: string) {
  const grupos = new Map<string, Transaction[]>()

  for (const transacao of transacoes) {
    const dia = chaveData(transacao.data)

    if (mes && !dia.startsWith(mes + '-')) continue

    const chave = mes ? dia : dia.slice(0, 7)
    const grupo = grupos.get(chave)
    if (grupo) {
      grupo.push(transacao)
    } else {
      grupos.set(chave, [transacao])
    }
  }

  const chaves = mes
    ? Array.from(
      { length: new Date(Number(mes.slice(0, 4)), Number(mes.slice(5)), 0).getDate() },
      (_, indice) => mes + '-' + String(indice + 1).padStart(2, '0'),
    )
    : [...grupos.keys()].sort()

  return chaves.map((chave) => ({
    rotulo: mes ? String(Number(chave.slice(-2))) : formatoMes.format(new Date(chave + '-01T12:00:00')),
    transacoes: grupos.get(chave) ?? [],
  }))
}
