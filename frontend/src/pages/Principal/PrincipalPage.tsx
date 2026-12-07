import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import styles from './PrincipalPage.module.css'
import { MonthFilter } from '../../components/ui/MonthFilter'
import { AppLayout } from '../../components/layout/AppLayout'
import { LoadingScreen } from '../../components/layout/LoadingScreen'
import { Icone } from '../../components/ui/Icone'
import type { NomeIcone } from '../../components/ui/Icone'
import { TransactionForm } from '../../components/transactions/TransactionForm'
import { BalanceCard } from '../../components/transactions/BalanceCard'
import { ForecastCard } from '../../components/transactions/ForecastCard'
import { MonthlyChart } from '../../components/transactions/charts/MonthlyChart'
import { ExpenseChart } from '../../components/transactions/charts/ExpenseChart'
import { InvestmentChart } from '../../components/transactions/charts/InvestmentChart'
import { useAuth } from '../../context/AuthContext'
import { buscarTransacoes } from '../../api/transactions'
import { buscarEntradasAutomaticas } from '../../api/recurringIncomes'
import { calcularPrevisao, mesSeguinte } from '../../utils/forecast'
import type { RecurringIncome } from '../../types/recurringIncome'
import { calcularSaldosPorCarteira, calcularTotais } from '../../utils/totals'
import { chaveData, formatarMoeda } from '../../utils/formatters'
import { formatarCategoria } from '../../types/category'
import { nomeCarteira } from '../../types/transaction'
import type { Transaction } from '../../types/transaction'

const QUANTIDADE_ULTIMAS = 5

type Grafico = 'movimentacao' | 'saidas' | 'investimentos'

interface AlternarPeriodoProps {
  geral: boolean
  onClick: () => void
}

function AlternarPeriodo({ geral, onClick }: AlternarPeriodoProps) {
  return (
    <button type="button" className="botao botao--secundario botao--sm" onClick={onClick}>
      {geral ? 'Ver mês' : 'Ver geral'}
    </button>
  )
}

function primeiroNome(nome: string | undefined): string {
  return String(nome || '').trim().split(/\s+/)[0] || ''
}

function dataDeHoje(): string {
  const texto = new Date().toLocaleDateString('pt-BR', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  })

  return texto.charAt(0).toUpperCase() + texto.slice(1)
}

interface IndicadorProps {
  rotulo: string
  valor: number
  icone: NomeIcone
  variante: 'entrada' | 'saida' | 'investimento'
  id: string
}

function Indicador({ rotulo, valor, icone, variante, id }: IndicadorProps) {
  return (
    <article className={`cartao ${styles.indicador}`}>
      <span className={`${styles['indicador-icone']} ${styles[variante]}`}>
        <Icone nome={icone} />
      </span>

      <div>
        <p className={styles['indicador-rotulo']}>{rotulo}</p>
        <p className={`${styles['indicador-valor']} numero`} id={id}>
          {formatarMoeda(valor)}
        </p>
      </div>
    </article>
  )
}

export function PrincipalPage() {
  const { usuario } = useAuth()

  const [transacoes, setTransacoes] = useState<Transaction[]>([])
  const [regras, setRegras] = useState<RecurringIncome[]>([])
  const [mes, setMes] = useState(() => chaveData(new Date()).slice(0, 7))
  const [graficosGerais, setGraficosGerais] = useState<Record<Grafico, boolean>>({
    movimentacao: false,
    saidas: false,
    investimentos: false,
  })
  const filtradas = useMemo(() => transacoes.filter((t) => chaveData(t.data).slice(0, 7) === mes), [transacoes, mes])
  const periodo = new Date(`${mes}-01T12:00:00`).toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' })
  const [carregando, setCarregando] = useState(true)

  const carregarDashboard = useCallback(async () => {
    try {
      // Sem as regras, a previsão mostra só as parcelas; o resto do dashboard segue normal
      const [listaRegras, resultado] = await Promise.all([
        buscarEntradasAutomaticas().catch((erro) => {
          console.error('Erro ao carregar entradas automáticas:', erro)
          return [] as RecurringIncome[]
        }),
        buscarTransacoes(),
      ])
      setRegras(listaRegras)
      setTransacoes(resultado)
    } catch (erro) {
      console.error('Erro ao carregar dashboard:', erro)
    } finally {
      setCarregando(false)
    }
  }, [])

  useEffect(() => {
    carregarDashboard()
  }, [carregarDashboard])

  const { entradas, saidas, investimentos } = calcularTotais(filtradas)
  const saldos = useMemo(() => calcularSaldosPorCarteira(transacoes), [transacoes])
  const hoje = chaveData(new Date())
  const historicoAteHoje = useMemo(
    () => transacoes.filter((transacao) => chaveData(transacao.data) <= hoje),
    [transacoes, hoje],
  )
  const saldoGeral = useMemo(() => calcularSaldosPorCarteira(historicoAteHoje).DINHEIRO, [historicoAteHoje])

  function alternarGrafico(grafico: Grafico) {
    setGraficosGerais((gerais) => ({ ...gerais, [grafico]: !gerais[grafico] }))
  }
  const saldoDoMes = useMemo(() => calcularSaldosPorCarteira(filtradas).DINHEIRO, [filtradas])
  // Previsão sempre do mês que vem (a partir de hoje), não do mês de referência
  const previsao = useMemo(
    () => calcularPrevisao(transacoes, regras, mesSeguinte(chaveData(new Date()).slice(0, 7))),
    [transacoes, regras],
  )
  const usaBeneficio = (carteira: 'VA_VR' | 'TRANSPORTE') =>
    transacoes.some((transacao) => transacao.carteira === carteira)
  const beneficios = (['VA_VR', 'TRANSPORTE'] as const)
    .filter(usaBeneficio)
    .map((carteira) => ({ rotulo: nomeCarteira(carteira), valor: saldos[carteira] }))

  const ultimas = useMemo(
    () =>
      [...filtradas]
        .sort((a, b) => new Date(b.data).getTime() - new Date(a.data).getTime())
        .slice(0, QUANTIDADE_ULTIMAS),
    [filtradas],
  )

  const nome = primeiroNome(usuario?.nome)

  return (
    <>
      {carregando ? <LoadingScreen /> : null}

      <AppLayout
        titulo={nome ? `Olá, ${nome}` : 'Olá!'}
        subtitulo={`${dataDeHoje()} · Resumo das suas finanças`}
        acoes={<TransactionForm onTransactionCreated={carregarDashboard} />}
      >
        <div className={styles.visaoGeral}>
          <BalanceCard
            saldoGeral={saldoGeral}
            saldoDoMes={saldoDoMes}
            periodo={periodo}
            beneficios={beneficios}
          />
          <ForecastCard previsao={previsao} />
        </div>

        <section className={styles.grade} aria-labelledby="tituloResumoMensal">
          <header className={styles.cabecalhoMensal}>
            <h2 className="cartao__titulo" id="tituloResumoMensal">Resumo mensal</h2>
            <MonthFilter mes={mes} onChange={setMes} />
          </header>

          <section className={styles['area-resumo']} aria-label="Entrada e saída">
            <Indicador id="totalEntrada" rotulo="Entradas" valor={entradas} icone="seta-entrada" variante="entrada" />
            <Indicador id="totalSaida" rotulo="Saídas" valor={saidas} icone="seta-saida" variante="saida" />
            <Indicador
              id="totalInvestimento"
              rotulo="Investimentos"
              valor={investimentos}
              icone="cofrinho"
              variante="investimento"
            />
          </section>

          <section className={`cartao ${styles['area-mensal']}`}>
            <div className={`cartao__cabecalho ${styles.cabecalhoGrafico}`}>
              <div>
                <h2 className="cartao__titulo">{graficosGerais.movimentacao ? 'Movimentação geral' : 'Gráfico mensal'}</h2>
                <p className="cartao__descricao desktop-apenas">{graficosGerais.movimentacao ? 'Por mês · histórico até hoje' : `Entradas e saídas por dia · ${periodo}`}</p>
              </div>

              <AlternarPeriodo geral={graficosGerais.movimentacao} onClick={() => alternarGrafico('movimentacao')} />
              <div className={styles.legenda}>
                <span><span className="ponto texto-entrada" />Entrada</span>
                <span><span className="ponto texto-saida" />Saída</span>
              </div>
            </div>

            <div className={styles.barras}>
              <MonthlyChart transacoes={graficosGerais.movimentacao ? historicoAteHoje : filtradas} mes={graficosGerais.movimentacao ? undefined : mes} />
            </div>
          </section>

          <section className={`cartao ${styles['area-saida']}`}>
            <div className={`cartao__cabecalho ${styles.cabecalhoGrafico}`}>
              <div>
                <h2 className="cartao__titulo">{graficosGerais.saidas ? 'Saídas gerais' : 'Gráfico de saída'}</h2>
                <p className="cartao__descricao desktop-apenas">{graficosGerais.saidas ? 'Gastos por categoria · histórico até hoje' : `Gastos por categoria · ${periodo}`}</p>
              </div>
              <AlternarPeriodo geral={graficosGerais.saidas} onClick={() => alternarGrafico('saidas')} />
            </div>

            <ExpenseChart transacoes={graficosGerais.saidas ? historicoAteHoje : filtradas} />
          </section>

          <section className={`cartao ${styles['area-investimento']}`}>
            <div className={`cartao__cabecalho ${styles.cabecalhoGrafico}`}>
              <div>
                <h2 className="cartao__titulo">{graficosGerais.investimentos ? 'Investimentos gerais' : 'Investimento'}</h2>
                <p className="cartao__descricao desktop-apenas">{graficosGerais.investimentos ? 'Por mês · histórico até hoje' : `Valor investido por dia · ${periodo}`}</p>
              </div>
              <AlternarPeriodo geral={graficosGerais.investimentos} onClick={() => alternarGrafico('investimentos')} />
            </div>

            <div className={styles.barras}>
              <InvestmentChart transacoes={graficosGerais.investimentos ? historicoAteHoje : filtradas} mes={graficosGerais.investimentos ? undefined : mes} />
            </div>
          </section>

          <section className={`cartao ${styles['area-ultimas']}`}>
            <div className="cartao__cabecalho">
              <div>
                <h2 className="cartao__titulo">Últimas transações</h2>
                <p className="cartao__descricao desktop-apenas">Movimentações mais recentes</p>
              </div>

              <Link to="/historico" className={styles['ver-tudo']}>
                Ver tudo
                <Icone nome="seta-direita" />
              </Link>
            </div>

            {ultimas.length === 0 ? (
              <p className={styles.vazio}>
                Nenhuma transação neste mês.<span className="desktop-apenas"> Clique em <strong>Nova transação</strong> para começar.</span>
              </p>
            ) : (
              <ul className={styles.lista}>
                {ultimas.map((transacao) => {
                  const entrada = transacao.tipo === 'ENTRADA'

                  return (
                    <li key={transacao.id}>
                      <span className={`${styles['lista-icone']} ${entrada ? styles.entrada : styles.saida}`}>
                        <Icone nome={entrada ? 'seta-entrada' : 'seta-saida'} />
                      </span>

                      <div className={styles['lista-texto']}>
                        <p className={styles['lista-categoria']}>
                          {transacao.parcelamento_id && transacao.numero_parcela
                            ? `${transacao.parcelamento_descricao} · ${transacao.numero_parcela}/${transacao.quantidade_parcelas}`
                            : formatarCategoria(transacao.categoria)}
                        </p>
                        <p className={styles['lista-data']}>
                          {new Date(transacao.data).toLocaleString('pt-BR', {
                            day: '2-digit',
                            month: 'short',
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                          {transacao.carteira && transacao.carteira !== 'DINHEIRO'
                            ? ` · ${nomeCarteira(transacao.carteira)}`
                            : null}
                        </p>
                      </div>

                      <span className={`${styles['lista-valor']} numero ${entrada ? 'texto-entrada' : 'texto-saida'}`}>
                        {entrada ? '+' : '-'} {formatarMoeda(transacao.valor)}
                      </span>
                    </li>
                  )
                })}
              </ul>
            )}
          </section>
        </section>
      </AppLayout>
    </>
  )
}
