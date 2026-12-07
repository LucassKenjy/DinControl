import { useCallback, useEffect, useMemo, useState } from 'react'
import styles from '../Saidas/SaidasPage.module.css'
import entradasStyles from './EntradasPage.module.css'
import historicoStyles from '../Historico/HistoricoPage.module.css'
import { AppLayout } from '../../components/layout/AppLayout'
import { LoadingScreen } from '../../components/layout/LoadingScreen'
import { Icone } from '../../components/ui/Icone'
import { RecurringIncomeForm } from '../../components/recurring/RecurringIncomeForm'
import { DeleteRecurringIncomeButton } from '../../components/recurring/DeleteRecurringIncomeButton'
import { TransactionHistory } from '../../components/transactions/TransactionHistory'
import { buscarTransacoes } from '../../api/transactions'
import { alterarEntradaAutomatica, buscarEntradasAutomaticas } from '../../api/recurringIncomes'
import { ApiError } from '../../api/client'
import { chaveData, formatarMoeda } from '../../utils/formatters'
import { useFeedback } from '../../utils/useFeedback'
import { formatarCategoria } from '../../types/category'
import { nomeCarteira } from '../../types/transaction'
import type { Transaction } from '../../types/transaction'
import { descreverFrequencia, formatarDia } from '../../types/recurringIncome'
import type { RecurringIncome } from '../../types/recurringIncome'

const FORMATO_MES = /^\d{4}-(0[1-9]|1[0-2])$/

function nomeDoMes(mes: string): string {
  return new Date(`${mes}-01T12:00:00`).toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' })
}

export function EntradasPage() {
  const [transacoes, setTransacoes] = useState<Transaction[]>([])
  const [regras, setRegras] = useState<RecurringIncome[]>([])
  const [carregando, setCarregando] = useState(true)
  const [erroCarregamento, setErroCarregamento] = useState(false)
  const [alterando, setAlterando] = useState<number | null>(null)
  const { feedback, mostrarSucesso, mostrarErro } = useFeedback()

  const [mes, setMes] = useState(() => chaveData(new Date()).slice(0, 7))
  // Firefox e Safari exibem type="month" como texto livre: o filtro só muda com um mês completo.
  const [mesDigitado, setMesDigitado] = useState(mes)

  const carregar = useCallback(async () => {
    try {
      // As entradas automáticas são criadas pelo servidor antes de responder
      const [listaRegras, listaTransacoes] = await Promise.all([buscarEntradasAutomaticas(), buscarTransacoes()])
      setRegras(listaRegras)
      setTransacoes(listaTransacoes)
      setErroCarregamento(false)
    } catch (erro) {
      console.error('Erro ao carregar entradas:', erro)
      setErroCarregamento(true)
    } finally {
      setCarregando(false)
    }
  }, [])

  useEffect(() => {
    carregar()
  }, [carregar])

  const entradas = useMemo(() => transacoes.filter((t) => t.tipo === 'ENTRADA'), [transacoes])
  const entradasDoMes = useMemo(() => entradas.filter((t) => chaveData(t.data).slice(0, 7) === mes), [entradas, mes])

  const totalDoMes = entradasDoMes.reduce((soma, t) => soma + Number(t.valor), 0)
  const automaticasDoMes = entradasDoMes.filter((t) => t.entrada_automatica_id)
  const totalAutomaticasDoMes = automaticasDoMes.reduce((soma, t) => soma + Number(t.valor), 0)

  const proxima = useMemo(() => {
    return regras
      .filter((regra) => regra.ativa && regra.proxima)
      .sort((a, b) => String(a.proxima).localeCompare(String(b.proxima)))[0] ?? null
  }, [regras])

  function selecionarMes(valor: string) {
    setMesDigitado(valor)
    if (FORMATO_MES.test(valor)) setMes(valor)
  }

  function aoExcluirTransacao(id: number) {
    setTransacoes((lista) => lista.filter((t) => t.id !== id))
    mostrarSucesso('Entrada excluída.')
  }

  function aoExcluirRegra(id: number) {
    setRegras((lista) => lista.filter((regra) => regra.id !== id))
    mostrarSucesso('Entrada automática excluída.')
  }

  async function aoEditarRegra(regraEditada: RecurringIncome) {
    setRegras((lista) => lista.map((r) => (r.id === regraEditada.id ? regraEditada : r)))
    mostrarSucesso('Entrada automática atualizada.')
    // A regra nova pode ter criado a entrada de hoje
    setTransacoes(await buscarTransacoes())
  }

  async function alternar(regra: RecurringIncome) {
    setAlterando(regra.id)

    try {
      const { entradaAutomatica } = await alterarEntradaAutomatica(regra.id, !regra.ativa)
      setRegras((lista) => lista.map((r) => (r.id === regra.id ? entradaAutomatica : r)))
      mostrarSucesso(entradaAutomatica.ativa ? 'Entrada automática retomada.' : 'Entrada automática pausada.')

      // Ao retomar, a entrada de hoje pode ter sido criada
      if (entradaAutomatica.ativa) {
        setTransacoes(await buscarTransacoes())
      }
    } catch (erro) {
      console.error('Erro ao alterar entrada automática:', erro)
      mostrarErro(erro instanceof ApiError ? erro.message : 'Erro ao conectar com o servidor.')
    } finally {
      setAlterando(null)
    }
  }

  const periodo = nomeDoMes(mes)

  return (
    <>
      {carregando ? <LoadingScreen /> : null}

      <AppLayout
        titulo="Entradas"
        subtitulo="Suas entradas do mês e as que caem sozinhas"
        acoes={<RecurringIncomeForm onSaved={carregar} />}
        feedback={feedback}
      >
        {erroCarregamento ? (
          <p className="alerta alerta--erro" role="alert">
            Não foi possível carregar suas entradas. Atualize a página para tentar de novo.
          </p>
        ) : null}

        <section className={`cartao ${styles.filtros}`} aria-label="Filtro de mês">
          <div className="campo">
            <label htmlFor="mesEntradas" className="campo__rotulo">Mês</label>
            <input
              id="mesEntradas"
              className="entrada"
              type="month"
              placeholder="AAAA-MM"
              value={mesDigitado}
              onChange={(event) => selecionarMes(event.target.value)}
              onBlur={() => setMesDigitado(mes)}
            />
          </div>
          <button type="button" className="botao" onClick={() => selecionarMes(chaveData(new Date()).slice(0, 7))}>
            Mês atual
          </button>
        </section>

        <section className={styles.resumo} aria-label="Resumo das entradas">
          <article className={`cartao ${styles.indicador}`}>
            <span className={styles.rotulo}>Entradas em {periodo}</span>
            <strong className={`${styles.valor} numero texto-entrada`} id="totalEntradasMes">
              {formatarMoeda(totalDoMes)}
            </strong>
          </article>

          <article className={`cartao ${styles.indicador}`}>
            <span className={styles.rotulo}>Automáticas em {periodo}</span>
            <strong className={`${styles.valor} numero`} id="totalAutomaticasMes">
              {formatarMoeda(totalAutomaticasDoMes)}
            </strong>
            <span className={styles.detalhe}>
              {automaticasDoMes.length === 1 ? '1 entrada' : `${automaticasDoMes.length} entradas`}
            </span>
          </article>

          <article className={`cartao ${styles.indicador}`}>
            <span className={styles.rotulo}>Próxima entrada automática</span>
            <strong className={`${styles.valor} numero`} id="proximaEntrada">
              {proxima ? formatarMoeda(proxima.valor) : '—'}
            </strong>
            <span className={styles.detalhe}>
              {proxima && proxima.proxima ? `${proxima.descricao} · ${formatarDia(proxima.proxima)}` : 'Nenhuma programada'}
            </span>
          </article>
        </section>

        <section className={`cartao ${styles.compras}`}>
          <div className="cartao__cabecalho">
            <div>
              <h2 className="cartao__titulo">Entradas automáticas</h2>
              <p className="cartao__descricao">No dia programado, o valor é somado ao saldo sozinho</p>
            </div>
          </div>

          {regras.length === 0 ? (
            <div className={styles.vazio}>
              <Icone nome="calendario" />
              <p>
                Nenhuma entrada automática ainda. Clique em <strong>Nova entrada automática</strong> para
                programar seu salário, VA/VR ou vale-combustível.
              </p>
            </div>
          ) : (
            <ul className={styles['lista-compras']} id="listaEntradasAutomaticas">
              {regras.map((regra) => (
                <li key={regra.id} className={[styles.compra, !regra.ativa && entradasStyles.pausada].filter(Boolean).join(' ')}>
                  <div className={styles['compra-topo']}>
                    <div className={styles['compra-texto']}>
                      <p className={styles['compra-nome']}>{regra.descricao}</p>
                      <p className={styles['compra-info']}>
                        <span className="numero texto-entrada">{formatarMoeda(regra.valor)}</span>
                        {' · '}
                        {descreverFrequencia(regra.frequencia, regra.dia)}
                        {' · '}
                        {formatarCategoria(regra.categoria)}
                        {regra.carteira !== 'DINHEIRO' ? ` · ${nomeCarteira(regra.carteira)}` : ''}
                      </p>
                    </div>

                    <div className={entradasStyles.acoes}>
                      <RecurringIncomeForm regra={regra} onSaved={aoEditarRegra} />
                      <DeleteRecurringIncomeButton
                        recurringIncomeId={regra.id}
                        descricao={regra.descricao}
                        onDeleted={aoExcluirRegra}
                      />
                    </div>
                  </div>

                  <div className={`${styles['compra-rodape']} ${entradasStyles.rodape}`}>
                    <span>
                      {regra.ativa
                        ? regra.proxima
                          ? <>Próxima: <span className="numero">{formatarDia(regra.proxima)}</span></>
                          : 'Sem próxima data'
                        : <span className={`selo ${entradasStyles['selo-pausada']}`}>Pausada</span>}
                    </span>

                    <button
                      type="button"
                      className="botao botao--sm"
                      disabled={alterando === regra.id}
                      onClick={() => alternar(regra)}
                    >
                      {regra.ativa ? 'Pausar' : 'Retomar'}
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className={`cartao ${historicoStyles['card-historico']} ${styles.historico}`}>
          <div className={`cartao__cabecalho ${styles['cabecalho-historico']}`}>
            <div>
              <h2 className="cartao__titulo">Entradas de {periodo}</h2>
              <p className="cartao__descricao">Entradas manuais e automáticas deste mês</p>
            </div>
          </div>

          {entradasDoMes.length === 0 ? (
            <p className={styles['vazio-mes']}>Nenhuma entrada em {periodo}.</p>
          ) : (
            <TransactionHistory styles={historicoStyles} transacoes={entradasDoMes} onDeleted={aoExcluirTransacao} />
          )}
        </section>
      </AppLayout>
    </>
  )
}
