import { MonthFilter } from '../../components/ui/MonthFilter'
import { useCallback, useEffect, useMemo, useState } from 'react'
import styles from './SaidasPage.module.css'
import historicoStyles from '../Historico/HistoricoPage.module.css'
import { AppLayout } from '../../components/layout/AppLayout'
import { LoadingScreen } from '../../components/layout/LoadingScreen'
import { Icone } from '../../components/ui/Icone'
import { InstallmentForm } from '../../components/installments/InstallmentForm'
import { DeleteInstallmentButton } from '../../components/installments/DeleteInstallmentButton'
import { TransactionHistory } from '../../components/transactions/TransactionHistory'
import { buscarTransacoes } from '../../api/transactions'
import { buscarParcelamentos } from '../../api/installments'
import { chaveData, formatarMoeda } from '../../utils/formatters'
import { useFeedback } from '../../utils/useFeedback'
import { formatarCategoria } from '../../types/category'
import type { Installment } from '../../types/installment'
import type { Transaction } from '../../types/transaction'

interface Andamento {
  parcelamento: Installment
  pagas: number
  restante: number
  proxima: Transaction | null
}

function nomeDoMes(mes: string): string {
  return new Date(`${mes}-01T12:00:00`).toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' })
}

export function SaidasPage() {
  const [transacoes, setTransacoes] = useState<Transaction[]>([])
  const [parcelamentos, setParcelamentos] = useState<Installment[]>([])
  const [carregando, setCarregando] = useState(true)
  const [erroCarregamento, setErroCarregamento] = useState(false)
  // Momento da última carga: separa as parcelas já vencidas das que ainda vão vencer.
  const [agora, setAgora] = useState(() => Date.now())
  const { feedback, mostrarSucesso } = useFeedback()

  const [mes, setMes] = useState(() => chaveData(new Date()).slice(0, 7))

  const carregar = useCallback(async () => {
    try {
      const [listaTransacoes, listaParcelamentos] = await Promise.all([buscarTransacoes(), buscarParcelamentos()])
      setTransacoes(listaTransacoes)
      setParcelamentos(listaParcelamentos)
      setAgora(Date.now())
      setErroCarregamento(false)
    } catch (erro) {
      console.error('Erro ao carregar saídas:', erro)
      setErroCarregamento(true)
    } finally {
      setCarregando(false)
    }
  }, [])

  useEffect(() => {
    carregar()
  }, [carregar])

  const saidas = useMemo(() => transacoes.filter((t) => t.tipo === 'SAIDA'), [transacoes])
  const saidasDoMes = useMemo(() => saidas.filter((t) => chaveData(t.data).slice(0, 7) === mes), [saidas, mes])

  const totalDoMes = saidasDoMes.reduce((soma, t) => soma + Number(t.valor), 0)
  const parcelasDoMes = saidasDoMes.filter((t) => t.parcelamento_id)
  const totalParcelasDoMes = parcelasDoMes.reduce((soma, t) => soma + Number(t.valor), 0)

  const andamentos = useMemo<Andamento[]>(() => {
    return parcelamentos.map((parcelamento) => {
      const parcelas = saidas
        .filter((t) => t.parcelamento_id === parcelamento.id)
        .sort((a, b) => new Date(a.data).getTime() - new Date(b.data).getTime())
      const futuras = parcelas.filter((t) => new Date(t.data).getTime() > agora)

      return {
        parcelamento,
        pagas: parcelas.length - futuras.length,
        restante: futuras.reduce((soma, t) => soma + Number(t.valor), 0),
        proxima: futuras[0] ?? null,
      }
    })
  }, [parcelamentos, saidas, agora])

  const faltaPagar = andamentos.reduce((soma, a) => soma + a.restante, 0)

  function aoExcluirTransacao(id: number) {
    setTransacoes((lista) => lista.filter((t) => t.id !== id))
    mostrarSucesso('Saída excluída.')
  }

  function aoExcluirParcelamento(id: number) {
    setParcelamentos((lista) => lista.filter((p) => p.id !== id))
    setTransacoes((lista) => lista.filter((t) => t.parcelamento_id !== id))
    mostrarSucesso('Compra parcelada excluída.')
  }

  const periodo = nomeDoMes(mes)

  return (
    <>
      {carregando ? <LoadingScreen /> : null}

      <AppLayout
        titulo="Saídas"
        subtitulo="Seus gastos do mês e as compras parceladas"
        acoes={<InstallmentForm onInstallmentCreated={carregar} />}
        feedback={feedback}
      >
        {erroCarregamento ? (
          <p className="alerta alerta--erro" role="alert">
            Não foi possível carregar suas saídas. Atualize a página para tentar de novo.
          </p>
        ) : null}

        <section className={`cartao ${styles.filtros}`} aria-label="Filtro de mês">
          <MonthFilter mes={mes} onChange={setMes} />
        </section>

        <section className={styles.resumo} aria-label="Resumo das saídas">
          <article className={`cartao ${styles.indicador}`}>
            <span className={styles.rotulo}>Saídas<span className="desktop-apenas"> em {periodo}</span></span>
            <strong className={`${styles.valor} numero texto-saida`} id="totalSaidasMes">
              {formatarMoeda(totalDoMes)}
            </strong>
          </article>

          <article className={`cartao ${styles.indicador}`}>
            <span className={styles.rotulo}>Parcelas<span className="desktop-apenas"> em {periodo}</span></span>
            <strong className={`${styles.valor} numero`} id="totalParcelasMes">
              {formatarMoeda(totalParcelasDoMes)}
            </strong>
            <span className={styles.detalhe}>
              {parcelasDoMes.length === 1 ? '1 parcela' : `${parcelasDoMes.length} parcelas`}
            </span>
          </article>

          <article className={`cartao ${styles.indicador}`}>
            <span className={styles.rotulo}>Falta pagar</span>
            <strong className={`${styles.valor} numero`} id="totalFaltaPagar">
              {formatarMoeda(faltaPagar)}
            </strong>
            <span className={`${styles.detalhe} desktop-apenas`}>Parcelas que ainda vão vencer</span>
          </article>
        </section>

        <section className={`cartao ${styles.compras}`}>
          <div className="cartao__cabecalho">
            <div>
              <h2 className="cartao__titulo">Compras parceladas</h2>
              <p className="cartao__descricao desktop-apenas">Andamento de cada compra, da mais recente para a mais antiga</p>
            </div>
          </div>

          {andamentos.length === 0 ? (
            <div className={styles.vazio}>
              <Icone nome="carteira" />
              <p>
                Nenhuma compra parcelada.<span className="desktop-apenas"> Clique em <strong>Nova saída parcelada</strong> para registrar uma compra e dividir o valor pelos meses.</span>
              </p>
            </div>
          ) : (
            <ul className={styles['lista-compras']} id="listaParcelamentos">
              {andamentos.map(({ parcelamento, pagas, restante, proxima }) => {
                const total = parcelamento.quantidade_parcelas
                const porcentagem = Math.round((pagas / total) * 100)
                const quitada = !proxima

                return (
                  <li key={parcelamento.id} className={styles.compra}>
                    <div className={styles['compra-topo']}>
                      <div className={styles['compra-texto']}>
                        <p className={styles['compra-nome']}>{parcelamento.descricao}</p>
                        <p className={styles['compra-info']}>
                          {formatarCategoria(parcelamento.categoria)} · {formatarMoeda(parcelamento.valor_total)} em{' '}
                          {total}x
                        </p>
                      </div>

                      <DeleteInstallmentButton
                        className={styles['compra-excluir']}
                        installmentId={parcelamento.id}
                        descricao={parcelamento.descricao}
                        quantidadeParcelas={total}
                        onDeleted={aoExcluirParcelamento}
                      />
                    </div>

                    <div
                      className={styles.barra}
                      role="progressbar"
                      aria-label={`Parcelas pagas de ${parcelamento.descricao}`}
                      aria-valuemin={0}
                      aria-valuemax={total}
                      aria-valuenow={pagas}
                    >
                      <span style={{ width: `${porcentagem}%` }} />
                    </div>

                    <div className={styles['compra-rodape']}>
                      <span className="numero">
                        {pagas} de {total} parcelas pagas
                      </span>
                      <span className={quitada ? 'texto-entrada' : undefined}>
                        {quitada
                          ? 'Quitada'
                          : <>
                              Próxima: <span className="numero">{formatarMoeda(proxima.valor)}</span> em{' '}
                              <span className="numero">{new Date(proxima.data).toLocaleDateString('pt-BR')}</span>
                              {' · '}falta <span className="numero">{formatarMoeda(restante)}</span>
                            </>}
                      </span>
                    </div>
                  </li>
                )
              })}
            </ul>
          )}
        </section>

        <section className={`cartao ${historicoStyles['card-historico']} ${styles.historico}`}>
          <div className={`cartao__cabecalho ${styles['cabecalho-historico']}`}>
            <div>
              <h2 className="cartao__titulo">Saídas de {periodo}</h2>
              <p className="cartao__descricao desktop-apenas">Gastos à vista e parcelas que vencem neste mês</p>
            </div>
          </div>

          {saidasDoMes.length === 0 ? (
            <p className={styles['vazio-mes']}>Nenhuma saída em {periodo}.</p>
          ) : (
            <TransactionHistory styles={historicoStyles} transacoes={saidasDoMes} onDeleted={aoExcluirTransacao} />
          )}
        </section>
      </AppLayout>
    </>
  )
}
