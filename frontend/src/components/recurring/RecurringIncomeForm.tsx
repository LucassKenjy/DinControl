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
import type { Frequencia, RecurringIncome } from '../../types/recurringIncome'
import { atualizarEntradaAutomatica, cadastrarEntradaAutomatica } from '../../api/recurringIncomes'
import { ApiError } from '../../api/client'
import formStyles from '../installments/InstallmentForm.module.css'

interface RecurringIncomeFormProps {
  /** Chamado depois de salvar, com a regra como ficou no servidor. */
  onSaved: (regra: RecurringIncome) => void | Promise<void>
  /** Quando informado, o formulário edita esta regra (botão de lápis). */
  regra?: RecurringIncome
  className?: string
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

function estadoInicial(regra?: RecurringIncome): FormState {
  const hoje = new Date()

  if (regra) {
    const categoriaConhecida = CATEGORIAS_ENTRADA.some(
      (opcao) => opcao.value === regra.categoria && opcao.value !== CATEGORIA_PERSONALIZADA,
    )
    const mensal = regra.frequencia === 'MENSAL'

    return {
      descricao: regra.descricao,
      valor: String(Number(regra.valor)),
      carteira: regra.carteira,
      frequencia: regra.frequencia,
      diaMes: mensal ? String(regra.dia) : String(hoje.getDate()),
      diaSemana: mensal ? String(hoje.getDay()) : String(regra.dia),
      categoria: categoriaConhecida ? regra.categoria : CATEGORIA_PERSONALIZADA,
      categoriaPersonalizada: categoriaConhecida ? '' : regra.categoria,
      inicio: regra.data_inicio,
    }
  }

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

/** Botão "Nova entrada automática" (ou o lápis de editar) e o modal. */
export function RecurringIncomeForm({ onSaved, regra, className }: RecurringIncomeFormProps) {
  const editando = Boolean(regra)
  const [aberto, setAberto] = useState(false)
  const [dados, setDados] = useState<FormState>(() => estadoInicial(regra))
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
    setDados(estadoInicial(regra))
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

    const payload = {
      descricao: dados.descricao.trim(),
      categoria: categoriaResolvida(),
      carteira: dados.carteira,
      valor,
      frequencia: dados.frequencia,
      dia,
      data_inicio: dados.inicio,
    }

    try {
      const { entradaAutomatica } = regra
        ? await atualizarEntradaAutomatica(regra.id, payload)
        : await cadastrarEntradaAutomatica(payload)

      setMensagem(regra ? 'Entrada automática atualizada!' : 'Entrada automática cadastrada!')
      setErro(false)
      await onSaved(entradaAutomatica)
      setTimeout(fechar, ATRASO_FECHAR)
    } catch (erroRequisicao) {
      console.error('Erro ao salvar entrada automática:', erroRequisicao)
      mostrarErro(
        erroRequisicao instanceof ApiError ? erroRequisicao.message : 'Erro ao salvar entrada automática.',
      )
      setSalvando(false)
    }
  }

  let resumo = valorValido && diaValido
    ? `${formatarMoeda(valor)} · ${descreverFrequencia(dados.frequencia, dia).toLowerCase()}`
    : null

  // Começando no passado, os dias que já passaram também viram entradas.
  // Na edição, as entradas que já caíram ficam como estão.
  if (resumo && editando) {
    resumo += ' · vale para as próximas entradas; as que já caíram não mudam'
  } else if (resumo && inicioValido && dados.inicio < chaveData(new Date())) {
    resumo += ' · as entradas desde a data de início também serão criadas'
  }

  return (
    <>
      {regra ? (
        <button
          type="button"
          className={['botao-icone', className].filter(Boolean).join(' ')}
          aria-label={`Editar ${regra.descricao}`}
          title="Editar entrada automática"
          onClick={abrir}
        >
          <Icone nome="lapis" />
        </button>
      ) : (
        <button className="botao botao--primario" id="abrirEntradaAutomatica" type="button" onClick={abrir}>
          <Icone nome="mais" />
          Nova entrada automática
        </button>
      )}

      {aberto ? (
        <Modal
          titulo={editando ? 'Editar entrada automática' : 'Nova entrada automática'}
          descricao="No dia programado, a entrada é somada ao saldo sozinha."
          textoConfirmar={salvando ? 'Salvando...' : editando ? 'Salvar' : 'Confirmar'}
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
