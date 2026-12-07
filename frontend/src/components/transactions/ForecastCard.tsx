import styles from './ForecastCard.module.css'
import { formatarMoeda } from '../../utils/formatters'
import type { Previsao } from '../../utils/forecast'

/** Quantos compromissos aparecem na lista antes do "e mais N". */
const LIMITE_ITENS = 6

interface ForecastCardProps {
  previsao: Previsao
  className?: string
}

function nomeDoMes(mes: string): string {
  return new Date(`${mes}-01T12:00:00`).toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' })
}

/** dd/mm a partir de AAAA-MM-DD */
function diaCurto(dia: string): string {
  return `${dia.slice(8, 10)}/${dia.slice(5, 7)}`
}

const ROTULO_ORIGEM = {
  automatica: 'Automática',
  parcela: 'Parcela',
  lancada: 'Lançada',
}

/** Previsão do saldo em conta para o mês seguinte. */
export function ForecastCard({ previsao, className }: ForecastCardProps) {
  const periodo = nomeDoMes(previsao.mes)
  const visiveis = previsao.itens.slice(0, LIMITE_ITENS)
  const restantes = previsao.itens.length - visiveis.length

  return (
    <section className={['cartao', styles.previsao, className].filter(Boolean).join(' ')} aria-labelledby="tituloPrevisao">
      <div className="cartao__cabecalho">
        <div>
          <h2 className="cartao__titulo" id="tituloPrevisao">Previsão para {periodo}</h2>
          <p className="cartao__descricao desktop-apenas">
            Saldo em conta com as entradas automáticas e as parcelas que já vão vencer
          </p>
        </div>
      </div>

      <div className={styles.numeros}>
        <div className={styles.numero}>
          <span className={styles.rotulo}>Entradas previstas</span>
          <strong className="numero texto-entrada" id="previsaoEntradas">{formatarMoeda(previsao.entradas)}</strong>
        </div>

        <div className={styles.numero}>
          <span className={styles.rotulo}>Saídas já programadas</span>
          <strong className="numero texto-saida" id="previsaoSaidas">{formatarMoeda(previsao.saidas)}</strong>
          <span className={`${styles.detalhe}${previsao.quantidadeParcelas === 0 ? " desktop-apenas" : ""}`}>
            {previsao.quantidadeParcelas === 0
              ? 'Nenhuma parcela'
              : `${formatarMoeda(previsao.parcelas)} em ${previsao.quantidadeParcelas === 1 ? '1 parcela' : `${previsao.quantidadeParcelas} parcelas`}`}
          </span>
        </div>

        <div className={`${styles.numero} ${styles.destaque}`}>
          <span className={styles.rotulo}>Saldo previsto</span>
          <strong className={`numero ${previsao.saldo < 0 ? 'texto-saida' : 'texto-entrada'}`} id="previsaoSaldo">
            {formatarMoeda(previsao.saldo)}
          </strong>
          <span className={styles.detalhe}>Antes dos gastos do dia a dia</span>
        </div>
      </div>

      {previsao.itens.length === 0 ? (
        <p className={styles.vazio}>
          Nada programado.<span className="desktop-apenas"> Cadastre entradas automáticas em <strong>Entradas</strong> e compras parceladas em <strong>Saídas</strong>.</span>
        </p>
      ) : (
        <ul className={styles.lista} id="listaPrevisao">
          {visiveis.map((item, indice) => {
            const entrada = item.tipo === 'ENTRADA'

            return (
              <li key={`${item.dia}-${item.descricao}-${indice}`}>
                <span className={`${styles.dia} numero`}>{diaCurto(item.dia)}</span>
                <span className={styles.descricao}>
                  <span className={styles.nome}>{item.descricao}</span>
                  <span className={styles.origem}>{ROTULO_ORIGEM[item.origem]}</span>
                </span>
                <span className={`numero ${entrada ? 'texto-entrada' : 'texto-saida'}`}>
                  {entrada ? '+' : '-'} {formatarMoeda(item.valor)}
                </span>
              </li>
            )
          })}

          {restantes > 0 ? (
            <li className={styles.mais}>e mais {restantes === 1 ? '1 item' : `${restantes} itens`}</li>
          ) : null}
        </ul>
      )}
    </section>
  )
}
