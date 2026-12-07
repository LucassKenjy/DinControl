import { useState } from 'react'
import { excluirParcelamento } from '../../api/installments'
import { ApiError } from '../../api/client'
import { Modal } from '../ui/Modal'
import modalStyles from '../ui/Modal.module.css'
import { Icone } from '../ui/Icone'

interface DeleteInstallmentButtonProps {
  className?: string
  installmentId: number
  /** Nome da compra mostrado na confirmação. */
  descricao: string
  quantidadeParcelas: number
  onDeleted: (id: number) => void
}

export function DeleteInstallmentButton({
  className,
  installmentId,
  descricao,
  quantidadeParcelas,
  onDeleted,
}: DeleteInstallmentButtonProps) {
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
      await excluirParcelamento(installmentId)
      setConfirmando(false)
      onDeleted(installmentId)
    } catch (erroRequisicao) {
      console.error('Erro ao excluir parcelamento:', erroRequisicao)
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
        title="Excluir compra parcelada"
        onClick={() => setConfirmando(true)}
      >
        <Icone nome="lixeira" />
      </button>

      {confirmando ? (
        <Modal
          titulo="Excluir compra parcelada?"
          textoConfirmar={excluindo ? 'Excluindo...' : 'Excluir'}
          perigo
          confirmarDesabilitado={excluindo}
          onConfirmar={aoConfirmar}
          onCancelar={fechar}
        >
          <p className={modalStyles['texto-modal']}>
            <strong>{descricao}</strong> e as {quantidadeParcelas} parcelas dela serão removidas do seu
            histórico, inclusive as que já venceram.
          </p>

          {erro ? <p className={modalStyles['erro-modal']}>{erro}</p> : null}
        </Modal>
      ) : null}
    </>
  )
}
