import { nomeCarteira } from '../../types/transaction'
import type { Transaction } from '../../types/transaction'
import { formatarCategoria } from '../../types/category'
import { formatarHorario, formatarMoeda, nomeTipo, normalizarTipo } from '../../utils/formatters'
import { DeleteTransactionButton } from './DeleteTransactionButton'
import { Icone } from '../ui/Icone'

interface TransactionRowProps {
  styles: Record<string, string>
  transacao: Transaction
  onDeleted: (id: number) => void
}

export function TransactionRow({ styles, transacao, onDeleted }: TransactionRowProps) {
  const entrada = normalizarTipo(transacao.tipo) === 'entrada'
  const sinal = entrada ? '+' : '-'
  const variante = entrada ? 'entrada' : 'saida'
  const categoria = formatarCategoria(transacao.categoria)
  const valor = `${sinal} ${formatarMoeda(transacao.valor)}`
  const parcela = transacao.parcelamento_id && transacao.numero_parcela
    ? `Parcela ${transacao.numero_parcela}/${transacao.quantidade_parcelas} · ${transacao.parcelamento_descricao}`
    : null

  return (
    <div className={styles['linha-historico']}>
      <span className={styles.categoria}>
        <span className={`${styles.icone} ${styles[`icone-${variante}`]}`}>
          <Icone nome={entrada ? 'seta-entrada' : 'seta-saida'} />
        </span>
        <span className={styles['texto-categoria']}>
          <span className={styles['nome-categoria']}>{categoria}</span>
          {parcela ? <span className={styles.parcela}>{parcela}</span> : null}
          {transacao.entrada_automatica_id ? (
            <span className={styles.parcela}>
              Entrada automática{transacao.entrada_automatica_descricao ? ` · ${transacao.entrada_automatica_descricao}` : ''}
            </span>
          ) : null}
          {transacao.carteira && transacao.carteira !== 'DINHEIRO' ? (
            <span className={`selo ${styles['selo-carteira']}`}>{nomeCarteira(transacao.carteira)}</span>
          ) : null}
        </span>
      </span>

      <span className={styles.tipo}>
        <span className={`selo selo--${variante}`}>{nomeTipo(transacao.tipo)}</span>

      </span>

      <span className={`${styles.horario} numero`}>{new Date(transacao.data).toLocaleDateString('pt-BR')} · {formatarHorario(transacao.data)}</span>

      <span className={`${styles['valor-transacao']} ${styles[`valor-${variante}`]} numero`}>
        {valor}
      </span>

      <DeleteTransactionButton
        className={styles['botao-excluir-transacao']}
        transactionId={transacao.id}
        descricao={parcela ? `${parcela}: ${valor}. As outras parcelas continuam registradas.` : `${categoria}: ${valor}.`}
        onDeleted={onDeleted}
      />
    </div>
  )
}
