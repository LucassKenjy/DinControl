import { useState } from 'react'
import { chaveData, formatarMoeda } from '../../utils/formatters'
import { Modal } from '../ui/Modal'
import { Icone } from '../ui/Icone'
import { Mensagem } from '../ui/Mensagem'
import { CategorySelector } from '../transactions/CategorySelector'
import { CustomCategoryInput } from '../transactions/CustomCategoryInput'
import { CATEGORIAS_ENTRADA, CATEGORIA_PERSONALIZADA } from '../../types/category'
import { CARTEIRAS } from '../../types/transaction'
import type { Carteira } from '../../types/transaction'
import { DIAS_SEMANA, descreverFrequencia } from '../../types/recurringIncome'
import type { Frequencia } from '../../types/recurringIncome'
import { cadastrarEntradaAutomatica } from '../../api/recurringIncomes'
import { ApiError } from '../../api/client'
import formStyles from '../installments/InstallmentForm.module.css'

interface RecurringIncomeFormProps {
  onCreated: () => void | Promise<void>
}

interface FormState {
  descricao: string
  valor: string
  carteira: Carteira
  frequencia: Frequencia
  diaMes: string
  diaSemana: string
  categoria: string
  categoriaPersonalizada: string
  inicio: string
}

const LIMITE_DESCRICAO = 120
/** Tempo mostrando o sucesso antes de fechar o modal. */
const ATRASO_FECHAR = 700

function estadoInicial(): FormState {
  const hoje = new Date()

  return {
    descricao: '',
    valor: '',
    carteira: 'DINHEIRO',
    frequencia: 'MENSAL',
    diaMes: String(hoje.getDate()),
    diaSemana: String(hoje.getDay()),
    categoria: 'Salario',
    categoriaPersonalizada: '',
    inicio: chaveData(hoje),
  }
}

/** Botão "Nova entrada automática" e o modal de cadastro. */
export function RecurringIncomeForm({ onCreated }: RecurringIncomeFormProps) {
  const [aberto, setAberto] = useState(false)
  const [dados, setDados] = useState<FormState>(estadoInicial)
  const [mensagem, setMensagem] = useState('')
  const [erro, setErro] = useState(false)
  const [salvando, setSalvando] = useState(false)

  function atualizar<K extends keyof FormState>(campo: K, valor: FormState[K]) {
    setDados((estado) => ({ ...estado, [campo]: valor }))
    setMensagem('')
  }

  function fechar() {
    setAberto(false)
    setMensagem('')
  }

  function abrir() {
    setDados(estadoInicial())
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
  const valorValido = dados.valor.trim() !== '' && Number.isFinite(valor) && valor > 0
  const mensal = dados.frequencia === 'MENSAL'
  const dia = Number(mensal ? dados.diaMes : dados.diaSemana)
  const diaValido = Number.isInteger(dia) && (mensal ? dia >= 1 && dia <= 31 : dia >= 0 && dia <= 6)
  const inicioValido = /^\d{4}-\d{2}-\d{2}$/.test(dados.inicio) &&
    Number.isFinite(new Date(`${dados.inicio}T12:00:00`).getTime())

  function validar(): string | null {
    if (!dados.descricao.trim()) return 'Digite uma descrição. Ex.: Salário, VA.'
    if (!valorValido) return 'Digite o valor da entrada.'
    if (!diaValido) return mensal ? 'Escolha um dia do mês entre 1 e 31.' : 'Escolha um dia da semana.'
    if (!categoriaResolvida()) {
      return dados.categoria === CATEGORIA_PERSONALIZADA
        ? 'Digite o nome da categoria personalizada.'
        : 'Selecione uma categoria.'
    }
    if (!inicioValido) return 'Selecione a data de início.'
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
      await cadastrarEntradaAutomatica({
        descricao: dados.descricao.trim(),
        categoria: categoriaResolvida(),
        carteira: dados.carteira,
        valor,
        frequencia: dados.frequencia,
        dia,
        data_inicio: dados.inicio,
      })

      setMensagem('Entrada automática cadastrada!')
      setErro(false)
      await onCreated()
      setTimeout(fechar, ATRASO_FECHAR)
    } catch (erroRequisicao) {
      console.error('Erro ao cadastrar entrada automática:', erroRequisicao)
      mostrarErro(
        erroRequisicao instanceof ApiError ? erroRequisicao.message : 'Erro ao cadastrar entrada automática.',
      )
      setSalvando(false)
    }
  }

  let resumo = valorValido && diaValido
    ? `${formatarMoeda(valor)} · ${descreverFrequencia(dados.frequencia, dia).toLowerCase()}`
    : null

  // Começando no passado, os dias que já passaram também viram entradas
  if (resumo && inicioValido && dados.inicio < chaveData(new Date())) {
    resumo += ' · as entradas desde a data de início também serão criadas'
  }

  return (
    <>
      <button className="botao botao--primario" id="abrirEntradaAutomatica" type="button" onClick={abrir}>
        <Icone nome="mais" />
        Nova entrada automática
      </button>

      {aberto ? (
        <Modal
          titulo="Nova entrada automática"
          descricao="No dia programado, a entrada é somada ao saldo sozinha."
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
              <label htmlFor="descricaoEntradaAutomatica" className="campo__rotulo">Descrição</label>
              <input
                id="descricaoEntradaAutomatica"
                className="entrada"
                placeholder="Ex.: Salário, VA, vale-combustível"
                maxLength={LIMITE_DESCRICAO}
                autoFocus
                value={dados.descricao}
                onChange={(event) => atualizar('descricao', event.target.value)}
              />
            </div>

            <div className={formStyles.linha}>
              <div className="campo">
                <label htmlFor="valorEntradaAutomatica" className="campo__rotulo">Valor</label>
                <div className="entrada-grupo">
                  <span className="entrada-grupo__prefixo">R$</span>
                  <input
                    type="number"
                    id="valorEntradaAutomatica"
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
                <label htmlFor="frequenciaEntradaAutomatica" className="campo__rotulo">Repete</label>
                <select
                  id="frequenciaEntradaAutomatica"
                  className="entrada"
                  value={dados.frequencia}
                  onChange={(event) => atualizar('frequencia', event.target.value as Frequencia)}
                >
                  <option value="MENSAL">Todo mês</option>
                  <option value="SEMANAL">Toda semana</option>
                </select>
              </div>
            </div>

            <div className="campo">
              {mensal ? (
                <>
                  <label htmlFor="diaEntradaAutomatica" className="campo__rotulo">Dia do mês</label>
                  <select
                    id="diaEntradaAutomatica"
                    className="entrada"
                    value={dados.diaMes}
                    onChange={(event) => atualizar('diaMes', event.target.value)}
                  >
                    {Array.from({ length: 31 }, (_, i) => String(i + 1)).map((d) => (
                      <option key={d} value={d}>
                        Dia {d}{Number(d) >= 29 ? ' (ou o último dia do mês)' : ''}
                      </option>
                    ))}
                  </select>
                </>
              ) : (
                <>
                  <label htmlFor="diaEntradaAutomatica" className="campo__rotulo">Dia da semana</label>
                  <select
                    id="diaEntradaAutomatica"
                    className="entrada"
                    value={dados.diaSemana}
                    onChange={(event) => atualizar('diaSemana', event.target.value)}
                  >
                    {DIAS_SEMANA.map((nome, indice) => (
                      <option key={nome} value={String(indice)}>
                        {nome.charAt(0).toUpperCase() + nome.slice(1)}
                      </option>
                    ))}
                  </select>
                </>
              )}
            </div>

            <div className="campo">
              <label htmlFor="carteiraEntradaAutomatica" className="campo__rotulo">Entra em qual saldo?</label>
              <select
                id="carteiraEntradaAutomatica"
                className="entrada"
                value={dados.carteira}
                onChange={(event) => atualizar('carteira', event.target.value as Carteira)}
              >
                {CARTEIRAS.map((opcao) => (
                  <option key={opcao.value} value={opcao.value}>
                    {opcao.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="campo">
              <label htmlFor="categoriaEntradaAutomatica" className="campo__rotulo">Categoria</label>
              <CategorySelector
                id="categoriaEntradaAutomatica"
                value={dados.categoria}
                options={CATEGORIAS_ENTRADA}
                onChange={(valorCategoria) => atualizar('categoria', valorCategoria)}
              />
              <CustomCategoryInput
                id="categoriaPersonalizadaEntradaAutomatica"
                visible={dados.categoria === CATEGORIA_PERSONALIZADA}
                value={dados.categoriaPersonalizada}
                onChange={(valorCategoria) => atualizar('categoriaPersonalizada', valorCategoria)}
              />
            </div>

            <div className="campo">
              <label htmlFor="inicioEntradaAutomatica" className="campo__rotulo">Começa a valer em</label>
              <input
                type="date"
                id="inicioEntradaAutomatica"
                className="entrada"
                required
                value={dados.inicio}
                onChange={(event) => atualizar('inicio', event.target.value)}
              />
            </div>

            <p className={formStyles.resumo} aria-live="polite" id="resumoEntradaAutomatica">
              {resumo ?? 'Informe o valor para ver o resumo.'}
            </p>

            <Mensagem id="mensagemEntradaAutomatica" texto={mensagem} tipo={erro ? 'erro' : 'sucesso'} />

            {/* Permite confirmar com Enter */}
            <button type="submit" hidden aria-hidden="true" tabIndex={-1} />
          </form>
        </Modal>
      ) : null}
    </>
  )
}
