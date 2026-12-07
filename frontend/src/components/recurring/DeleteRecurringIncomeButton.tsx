import { useState } from 'react'
import { excluirEntradaAutomatica } from '../../api/recurringIncomes'
import { ApiError } from '../../api/client'
import { Modal } from '../ui/Modal'
import modalStyles from '../ui/Modal.module.css'
import { Icone } from '../ui/Icone'

interface DeleteRecurringIncomeButtonProps {
  className?: string
  recurringIncomeId: number
  /** Nome mostrado na confirmação. */
  descricao: string
  onDeleted: (id: number) => void
}

export function DeleteRecurringIncomeButton({
  className,
  recurringIncomeId,
  descricao,
  onDeleted,
}: DeleteRecurringIncomeButtonProps) {
  const [confirmando, setConfirmando] = useState(false)
  const [excluindo, setExcluindo] = useState(false)
  const [erro, setErro] = useState('')

  function fechar() {
    setConfirmando(false)
    setErro('')
  }

  async function aoConfirmar() {
    setExcluindo(true)
    setErro('')

    try {
      await excluirEntradaAutomatica(recurringIncomeId)
      setConfirmando(false)
      onDeleted(recurringIncomeId)
    } catch (erroRequisicao) {
      console.error('Erro ao excluir entrada automática:', erroRequisicao)
      setErro(erroRequisicao instanceof ApiError ? erroRequisicao.message : 'Erro ao conectar com o servidor.')
    } finally {
      setExcluindo(false)
    }
  }

  return (
    <>
      <button
        type="button"
        className={['botao-icone botao-icone--perigo', className].filter(Boolean).join(' ')}
        aria-label={`Excluir ${descricao}`}
        title="Excluir entrada automática"
        onClick={() => setConfirmando(true)}
      >
        <Icone nome="lixeira" />
      </button>

      {confirmando ? (
        <Modal
          titulo="Excluir entrada automática?"
          textoConfirmar={excluindo ? 'Excluindo...' : 'Excluir'}
          perigo
          confirmarDesabilitado={excluindo}
          onConfirmar={aoConfirmar}
          onCancelar={fechar}
        >
          <p className={modalStyles['texto-modal']}>
            <strong>{descricao}</strong> deixa de ser criada nos próximos dias. As entradas que já caíram
            continuam no seu histórico e no saldo.
          </p>

          {erro ? <p className={modalStyles['erro-modal']}>{erro}</p> : null}
        </Modal>
      ) : null}
    </>
  )
}
