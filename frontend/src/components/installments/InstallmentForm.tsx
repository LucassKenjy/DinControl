import { useState } from 'react'
import { chaveData, formatarMoeda } from '../../utils/formatters'
import { dataDaParcela, dividirEmParcelas } from '../../utils/installments'
import { Modal } from '../ui/Modal'
import { Icone } from '../ui/Icone'
import { Mensagem } from '../ui/Mensagem'
import { CategorySelector } from '../transactions/CategorySelector'
import { CustomCategoryInput } from '../transactions/CustomCategoryInput'
import { CATEGORIAS_SAIDA, CATEGORIA_PERSONALIZADA } from '../../types/category'
import { cadastrarParcelamento } from '../../api/installments'
import { ApiError } from '../../api/client'
import styles from './InstallmentForm.module.css'

interface InstallmentFormProps {
  onInstallmentCreated: () => void | Promise<void>
}

interface FormState {
  descricao: string
  valor: string
  parcelas: string
  categoria: string
  categoriaPersonalizada: string
  data: string
}

const ESTADO_INICIAL: FormState = {
  descricao: '',
  valor: '',
  parcelas: '2',
  categoria: '',
  categoriaPersonalizada: '',
  data: '',
}

export const MINIMO_PARCELAS = 2
export const MAXIMO_PARCELAS = 120
const LIMITE_DESCRICAO = 120

/** Tempo mostrando o sucesso antes de fechar o modal. */
const ATRASO_FECHAR = 700

function mesCurto(data: Date): string {
  return data.toLocaleDateString('pt-BR', { month: 'short', year: 'numeric' }).replace('.', '').replace(' de ', '/')
}

/** Botão "Nova saída parcelada" e o modal de cadastro. */
export function InstallmentForm({ onInstallmentCreated }: InstallmentFormProps) {
  const [aberto, setAberto] = useState(false)
  const [dados, setDados] = useState<FormState>(ESTADO_INICIAL)
  const [mensagem, setMensagem] = useState('')
  const [erro, setErro] = useState(false)
  const [salvando, setSalvando] = useState(false)

  function atualizar<K extends keyof FormState>(campo: K, valor: FormState[K]) {
    setDados((estado) => ({ ...estado, [campo]: valor }))
    setMensagem('')
  }

  function fechar() {
    setAberto(false)
    setDados(ESTADO_INICIAL)
    setMensagem('')
  }

  function abrir() {
    setDados({ ...ESTADO_INICIAL, data: chaveData(new Date()) })
    setMensagem('')
    setSalvando(false)
    setAberto(true)
  }

  function mostrarErro(texto: string) {
    setMensagem(texto)
    setErro(true)
  }

  function categoriaResolvida(): string {
    return dados.categoria === CATEGORIA_PERSONALIZADA ? dados.categoriaPersonalizada.trim() : dados.categoria
  }

  const valor = Number(dados.valor.trim())
  const quantidade = Number(dados.parcelas)
  const primeira = new Date(`${dados.data}T12:00:00`)
  const quantidadeValida = Number.isInteger(quantidade) && quantidade >= MINIMO_PARCELAS && quantidade <= MAXIMO_PARCELAS
  const dataValida = Boolean(dados.data) && Number.isFinite(primeira.getTime())
  const valorValido = dados.valor.trim() !== '' && Number.isFinite(valor) && valor > 0

  function validar(): string | null {
    if (!dados.descricao.trim()) return 'Digite uma descrição para a compra.'
    if (!valorValido) return 'Digite o valor total da compra.'
    if (!quantidadeValida) return `O número de parcelas deve ser entre ${MINIMO_PARCELAS} e ${MAXIMO_PARCELAS}.`
    if (Math.round(valor * 100) < quantidade) return 'O valor total é pequeno demais para tantas parcelas.'
    if (!categoriaResolvida()) {
      return dados.categoria === CATEGORIA_PERSONALIZADA
        ? 'Digite o nome da categoria personalizada.'
        : 'Selecione uma categoria para a saída.'
    }
    if (!dataValida) return 'Selecione a data da primeira parcela.'
    return null
  }

  async function aoConfirmar() {
    setMensagem('')

    const erroValidacao = validar()

    if (erroValidacao) {
      mostrarErro(erroValidacao)
      return
    }

    setSalvando(true)

    try {
      await cadastrarParcelamento({
        descricao: dados.descricao.trim(),
        categoria: categoriaResolvida(),
        valor_total: valor,
        quantidade_parcelas: quantidade,
        data_primeira_parcela: primeira.toISOString(),
      })

      setMensagem('Saída parcelada cadastrada com sucesso!')
      setErro(false)
      await onInstallmentCreated()
      setTimeout(fechar, ATRASO_FECHAR)
    } catch (erroRequisicao) {
      console.error('Erro ao cadastrar parcelamento:', erroRequisicao)
      mostrarErro(erroRequisicao instanceof ApiError ? erroRequisicao.message : 'Erro ao cadastrar saída parcelada.')
      setSalvando(false)
    }
  }

  // Resumo ao vivo: "3x de R$ 33,33" e o período das parcelas
  let resumo: string | null = null

  if (valorValido && quantidadeValida && Math.round(valor * 100) >= quantidade) {
    const parcelas = dividirEmParcelas(valor, quantidade)
    const maior = parcelas[0]
    const menor = parcelas[parcelas.length - 1]
    const comMaior = parcelas.filter((parcela) => parcela === maior).length

    resumo = maior === menor
      ? `${quantidade}x de ${formatarMoeda(maior)}`
      : `${comMaior}x de ${formatarMoeda(maior)} + ${quantidade - comMaior}x de ${formatarMoeda(menor)}`

    if (dataValida) {
      resumo += ` · de ${mesCurto(primeira)} a ${mesCurto(dataDaParcela(primeira, quantidade - 1))}`
    }
  }

  return (
    <>
      <button className="botao botao--primario" id="abrirParcelamento" type="button" onClick={abrir}>
        <Icone nome="mais" />
        Nova saída parcelada
      </button>

      {aberto ? (
        <Modal
          titulo="Nova saída parcelada"
          descricao="Cada parcela entra como uma saída no mês em que vence."
          textoConfirmar={salvando ? 'Salvando...' : 'Confirmar'}
          confirmarDesabilitado={salvando}
          onConfirmar={aoConfirmar}
          onCancelar={fechar}
        >
          <form
            onSubmit={(evento) => {
              evento.preventDefault()
              aoConfirmar()
            }}
          >
            <div className="campo">
              <label htmlFor="descricaoParcelamento" className="campo__rotulo">Descrição</label>
              <input
                id="descricaoParcelamento"
                className="entrada"
                placeholder="Ex.: Geladeira, notebook, curso"
                maxLength={LIMITE_DESCRICAO}
                autoFocus
                value={dados.descricao}
                onChange={(event) => atualizar('descricao', event.target.value)}
              />
            </div>

            <div className={styles.linha}>
              <div className="campo">
                <label htmlFor="valorParcelamento" className="campo__rotulo">Valor total</label>
                <div className="entrada-grupo">
                  <span className="entrada-grupo__prefixo">R$</span>
                  <input
                    type="number"
                    id="valorParcelamento"
                    className="entrada numero"
                    step="0.01"
                    min="0"
                    placeholder="0,00"
                    inputMode="decimal"
                    value={dados.valor}
                    onChange={(event) => atualizar('valor', event.target.value)}
                  />
                </div>
              </div>

              <div className="campo">
                <label htmlFor="parcelasParcelamento" className="campo__rotulo">Parcelas</label>
                <div className="entrada-grupo">
                  <input
                    type="number"
                    id="parcelasParcelamento"
                    className={`entrada numero ${styles['com-sufixo']}`}
                    step="1"
                    min={MINIMO_PARCELAS}
                    max={MAXIMO_PARCELAS}
                    inputMode="numeric"
                    value={dados.parcelas}
                    onChange={(event) => atualizar('parcelas', event.target.value)}
                  />
                  <span className={`entrada-grupo__prefixo ${styles.sufixo}`}>vezes</span>
                </div>
              </div>
            </div>

            <div className="campo">
              <label htmlFor="categoriaParcelamento" className="campo__rotulo">Categoria</label>
              <CategorySelector
                id="categoriaParcelamento"
                value={dados.categoria}
                options={CATEGORIAS_SAIDA}
                onChange={(valorCategoria) => atualizar('categoria', valorCategoria)}
              />
              <CustomCategoryInput
                id="categoriaPersonalizadaParcelamento"
                visible={dados.categoria === CATEGORIA_PERSONALIZADA}
                value={dados.categoriaPersonalizada}
                onChange={(valorCategoria) => atualizar('categoriaPersonalizada', valorCategoria)}
              />
            </div>

            <div className="campo">
              <label htmlFor="dataParcelamento" className="campo__rotulo">Data da 1ª parcela</label>
              <input
                type="date"
                id="dataParcelamento"
                className="entrada"
                required
                value={dados.data}
                onChange={(event) => atualizar('data', event.target.value)}
              />
            </div>

            <p className={styles.resumo} aria-live="polite" id="resumoParcelamento">
              {resumo ?? 'Informe o valor e o número de parcelas para ver o resumo.'}
            </p>

            <Mensagem id="mensagemParcelamento" texto={mensagem} tipo={erro ? 'erro' : 'sucesso'} />

            {/* Permite confirmar com Enter */}
            <button type="submit" hidden aria-hidden="true" tabIndex={-1} />
          </form>
        </Modal>
      ) : null}
    </>
  )
}
