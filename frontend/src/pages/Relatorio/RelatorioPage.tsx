import { useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import styles from './RelatorioPage.module.css'
import { AppLayout } from '../../components/layout/AppLayout'
import { LoadingScreen } from '../../components/layout/LoadingScreen'
import { MonthFilter } from '../../components/ui/MonthFilter'
import { Icone } from '../../components/ui/Icone'
import { buscarTransacoes } from '../../api/transactions'
import { chaveData, formatarMoeda } from '../../utils/formatters'
import { gerarRelatorioMensal, mesAnterior, variacao } from '../../utils/monthlyReport'
import type { LinhaCategoria } from '../../utils/monthlyReport'
import { formatarCategoria } from '../../types/category'
import { CARTEIRAS, nomeCarteira } from '../../types/transaction'
import type { Transaction } from '../../types/transaction'

const FORMATO_MES = /^\d{4}-(0[1-9]|1[0-2])$/

function nomeDoMes(mes: string): string {
  return new Date(`${mes}-01T12:00:00`).toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' })
}

function maiuscula(texto: string): string {
  return texto.charAt(0).toUpperCase() + texto.slice(1)
}

interface ComparacaoProps {
  atual: number
  anterior: number
  /** Para saídas, subir é ruim. */
  inverter?: boolean
}

/** "▲ 12,5% vs. novembro" */
function Comparacao({ atual, anterior, inverter = false }: ComparacaoProps) {
  const porcentagem = variacao(atual, anterior)

  if (porcentagem === null) {
    return <span className={styles.comparacao}>Sem dados no mês anterior</span>
  }

  const subiu = porcentagem > 0
  const bom = porcentagem === 0 ? null : inverter ? !subiu : subiu

  return (
    <span className={[styles.comparacao, bom === true && styles.bom, bom === false && styles.ruim].filter(Boolean).join(' ')}>
      {porcentagem === 0 ? '=' : subiu ? '▲' : '▼'}{' '}
      {Math.abs(porcentagem).toLocaleString('pt-BR', { maximumFractionDigits: 1 })}% vs. mês anterior
    </span>
  )
}

interface TabelaCategoriasProps {
  titulo: string
  linhas: LinhaCategoria[]
  total: number
  variante: 'entrada' | 'saida'
}

function TabelaCategorias({ titulo, linhas, total, variante }: TabelaCategoriasProps) {
  return (
    <section className={`cartao ${styles.bloco}`}>
      <div className="cartao__cabecalho">
        <div>
          <h2 className="cartao__titulo">{titulo}</h2>
          <p className="cartao__descricao">Total de {formatarMoeda(total)}</p>
        </div>
      </div>

      {linhas.length === 0 ? (
        <p className={styles.vazio}>Nenhuma {variante === 'entrada' ? 'entrada' : 'saída'} neste mês.</p>
      ) : (
        <ul className={styles.categorias}>
          {linhas.map((linha) => (
            <li key={linha.categoria}>
              <div className={styles['categoria-topo']}>
                <span className={styles['categoria-nome']}>{formatarCategoria(linha.categoria)}</span>
                <span className={`numero ${variante === 'entrada' ? 'texto-entrada' : 'texto-saida'}`}>
                  {formatarMoeda(linha.valor)}
                </span>
              </div>
              <div className={styles.barra} aria-hidden="true">
                <span className={styles[`barra-${variante}`]} style={{ width: `${linha.porcentagem}%` }} />
              </div>
              <span className={styles['categoria-info']}>
                {linha.porcentagem.toLocaleString('pt-BR', { maximumFractionDigits: 1 })}% ·{' '}
                {linha.quantidade === 1 ? '1 lançamento' : `${linha.quantidade} lançamentos`}
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

function descricaoTransacao(transacao: Transaction): string {
  const partes = [formatarCategoria(transacao.categoria)]

  if (transacao.parcelamento_id && transacao.parcelamento_descricao) {
    partes.push(`${transacao.parcelamento_descricao} ${transacao.numero_parcela}/${transacao.quantidade_parcelas}`)
  }

  if (transacao.entrada_automatica_id) {
    partes.push(transacao.entrada_automatica_descricao ? `Automática · ${transacao.entrada_automatica_descricao}` : 'Automática')
  }

  return partes.join(' · ')
}

export function RelatorioPage() {
  const [parametros, setParametros] = useSearchParams()
  const mesDaUrl = parametros.get('mes') ?? ''
  const mes = FORMATO_MES.test(mesDaUrl) ? mesDaUrl : chaveData(new Date()).slice(0, 7)

  const [transacoes, setTransacoes] = useState<Transaction[]>([])
  const [carregando, setCarregando] = useState(true)
  const [erroCarregamento, setErroCarregamento] = useState(false)

  useEffect(() => {
    buscarTransacoes()
      .then((resultado) => setTransacoes(resultado))
      .catch((erro) => {
        console.error('Erro ao carregar relatório:', erro)
        setErroCarregamento(true)
      })
      .finally(() => setCarregando(false))
  }, [])

  const relatorio = useMemo(() => gerarRelatorioMensal(transacoes, mes), [transacoes, mes])
  const periodo = nomeDoMes(mes)
  const periodoAnterior = nomeDoMes(mesAnterior(mes))
  const { totais, anterior } = relatorio

  // Só mostra os vales que tiveram movimento no mês
  const carteirasUsadas = CARTEIRAS.filter(
    (opcao) => opcao.value === 'DINHEIRO' ||
      relatorio.porCarteira[opcao.value].entradas > 0 ||
      relatorio.porCarteira[opcao.value].saidas > 0,
  )

  function trocarMes(novo: string) {
    setParametros({ mes: novo }, { replace: true })
  }

  return (
    <>
      {carregando ? <LoadingScreen /> : null}

      <AppLayout
        titulo={`Relatório de ${periodo}`}
        subtitulo="Entradas e saídas do mês, por categoria e por saldo"
        voltar={{ para: '/historico', texto: 'Histórico' }}
        acoes={
          <button type="button" className={`botao botao--primario ${styles['nao-imprimir']}`} onClick={() => window.print()}>
            <Icone nome="nota" />
            Imprimir ou salvar PDF
          </button>
        }
      >
        <section className={`cartao ${styles.filtros} ${styles['nao-imprimir']}`} aria-label="Mês do relatório">
          <MonthFilter key={mes} mes={mes} onChange={trocarMes} />
        </section>

        {erroCarregamento ? (
          <p className="alerta alerta--erro" role="alert">
            Não foi possível carregar suas transações. Atualize a página para tentar de novo.
          </p>
        ) : null}

        <section className={styles.totais} aria-label="Totais do mês">
          <article className={`cartao ${styles.total}`}>
            <span className={styles.rotulo}>Entradas</span>
            <strong className="numero texto-entrada" id="relatorioEntradas">{formatarMoeda(totais.entradas)}</strong>
            <Comparacao atual={totais.entradas} anterior={anterior.entradas} />
          </article>

          <article className={`cartao ${styles.total}`}>
            <span className={styles.rotulo}>Saídas</span>
            <strong className="numero texto-saida" id="relatorioSaidas">{formatarMoeda(totais.saidas)}</strong>
            <Comparacao atual={totais.saidas} anterior={anterior.saidas} inverter />
          </article>

          <article className={`cartao ${styles.total} ${styles.destaque}`}>
            <span className={styles.rotulo}>Saldo do mês</span>
            <strong className={`numero ${totais.saldo < 0 ? 'texto-saida' : 'texto-entrada'}`} id="relatorioSaldo">
              {formatarMoeda(totais.saldo)}
            </strong>
            <span className={styles.comparacao}>
              Em {periodoAnterior}: {formatarMoeda(anterior.saldo)}
            </span>
          </article>
        </section>

        <div className={styles.grade}>
          <TabelaCategorias titulo="Entradas por categoria" linhas={relatorio.entradasPorCategoria} total={totais.entradas} variante="entrada" />
          <TabelaCategorias titulo="Saídas por categoria" linhas={relatorio.saidasPorCategoria} total={totais.saidas} variante="saida" />

          <section className={`cartao ${styles.bloco}`}>
            <div className="cartao__cabecalho">
              <div>
                <h2 className="cartao__titulo">Por saldo</h2>
                <p className="cartao__descricao">Conta e vales separados</p>
              </div>
            </div>

            <table className={`${styles.tabela} ${styles.carteiras}`}>
              <thead>
                <tr>
                  <th scope="col">Saldo</th>
                  <th scope="col">Entradas</th>
                  <th scope="col">Saídas</th>
                  <th scope="col">Resultado</th>
                </tr>
              </thead>
              <tbody>
                {carteirasUsadas.map((opcao) => {
                  const linha = relatorio.porCarteira[opcao.value]

                  return (
                    <tr key={opcao.value}>
                      <th scope="row">{opcao.curto}</th>
                      <td className="numero texto-entrada" data-rotulo="Entradas">{formatarMoeda(linha.entradas)}</td>
                      <td className="numero texto-saida" data-rotulo="Saídas">{formatarMoeda(linha.saidas)}</td>
                      <td className={`numero ${linha.saldo < 0 ? 'texto-saida' : ''}`} data-rotulo="Resultado">{formatarMoeda(linha.saldo)}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </section>

          <section className={`cartao ${styles.bloco}`}>
            <div className="cartao__cabecalho">
              <div>
                <h2 className="cartao__titulo">Destaques</h2>
                <p className="cartao__descricao">{relatorio.quantidade === 1 ? '1 lançamento' : `${relatorio.quantidade} lançamentos`} no mês</p>
              </div>
            </div>

            <dl className={styles.destaques}>
              <div>
                <dt>Parcelas pagas</dt>
                <dd className="numero">
                  {formatarMoeda(relatorio.parcelas.valor)}
                  <span>{relatorio.parcelas.quantidade === 1 ? '1 parcela' : `${relatorio.parcelas.quantidade} parcelas`}</span>
                </dd>
              </div>
              <div>
                <dt>Entradas automáticas</dt>
                <dd className="numero">
                  {formatarMoeda(relatorio.automaticas.valor)}
                  <span>{relatorio.automaticas.quantidade === 1 ? '1 entrada' : `${relatorio.automaticas.quantidade} entradas`}</span>
                </dd>
              </div>
              <div>
                <dt>Maior saída</dt>
                <dd className="numero">
                  {relatorio.maiorSaida ? formatarMoeda(relatorio.maiorSaida.valor) : '—'}
                  <span>
                    {relatorio.maiorSaida
                      ? `${formatarCategoria(relatorio.maiorSaida.categoria)} · ${new Date(relatorio.maiorSaida.data).toLocaleDateString('pt-BR')}`
                      : 'Nenhuma saída'}
                  </span>
                </dd>
              </div>
              <div>
                <dt>Média de saídas por dia</dt>
                <dd className="numero">
                  {formatarMoeda(relatorio.mediaDiariaSaidas)}
                  <span>{relatorio.diasConsiderados === 1 ? 'em 1 dia' : `em ${relatorio.diasConsiderados} dias`}</span>
                </dd>
              </div>
            </dl>
          </section>
        </div>

        <section className={`cartao ${styles.bloco}`}>
          <div className="cartao__cabecalho">
            <div>
              <h2 className="cartao__titulo">Todas as movimentações</h2>
              <p className="cartao__descricao">{maiuscula(periodo)}, da mais antiga para a mais recente</p>
            </div>
          </div>

          {relatorio.transacoes.length === 0 ? (
            <p className={styles.vazio}>Nenhuma movimentação em {periodo}.</p>
          ) : (
            <table className={`${styles.tabela} ${styles.movimentacoes}`} id="relatorioMovimentacoes">
              <thead>
                <tr>
                  <th scope="col">Data</th>
                  <th scope="col">Descrição</th>
                  <th scope="col" className={styles['so-desktop']}>Saldo</th>
                  <th scope="col">Valor</th>
                </tr>
              </thead>
              <tbody>
                {relatorio.transacoes.map((transacao) => {
                  const entrada = transacao.tipo === 'ENTRADA'

                  return (
                    <tr key={transacao.id}>
                      <td className="numero">{new Date(transacao.data).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })}</td>
                      <td className={styles.descricao}>{descricaoTransacao(transacao)}</td>
                      <td className={styles['so-desktop']}>{nomeCarteira(transacao.carteira)}</td>
                      <td className={`numero ${entrada ? 'texto-entrada' : 'texto-saida'}`}>
                        {entrada ? '+' : '-'} {formatarMoeda(transacao.valor)}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
              <tfoot>
                <tr>
                  <th scope="row" colSpan={2}>Saldo do mês</th>
                  <td className={styles['so-desktop']} />
                  <td className={`numero ${totais.saldo < 0 ? 'texto-saida' : 'texto-entrada'}`}>{formatarMoeda(totais.saldo)}</td>
                </tr>
              </tfoot>
            </table>
          )}
        </section>
      </AppLayout>
    </>
  )
}
