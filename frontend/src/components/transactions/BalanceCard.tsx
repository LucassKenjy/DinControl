import { useState } from 'react'
import styles from './BalanceCard.module.css'
import { Icone } from '../ui/Icone'
import { formatarMoeda } from '../../utils/formatters'

export interface SaldoBeneficio {
  rotulo: string
  valor: number
}

interface BalanceCardProps {
  saldoGeral: number
  saldoDoMes: number
  periodo: string
  /** Saldos acumulados dos benefícios (VA/VR, vale-combustível...). */
  beneficios?: SaldoBeneficio[]
  className?: string
}

export function BalanceCard({ saldoGeral, saldoDoMes, periodo, beneficios = [], className }: BalanceCardProps) {
  const [mostrarMes, setMostrarMes] = useState(false)
  const saldo = mostrarMes ? saldoDoMes : saldoGeral
  const negativo = saldo < 0

  return (
    <section className={['cartao', styles.saldo, className].filter(Boolean).join(' ')}>
      <div className={styles.info}>
        <div aria-live="polite" aria-atomic="true">
          <div className={styles.rotulo}>
            <Icone nome="carteira" />
            {mostrarMes ? `Saldo do mês · ${periodo}` : 'Saldo geral em conta'}
          </div>

          <div
            className={[styles.valor, negativo && styles.negativo, 'numero'].filter(Boolean).join(' ')}
            id="valorSaldo"
          >
            {formatarMoeda(saldo)}
          </div>

          <span className={`selo ${negativo ? 'selo--saida' : 'selo--entrada'}`} id="indicadorSaldo">
            <span className="ponto" />
            {saldo === 0 ? 'Saldo zerado' : negativo ? 'Saídas acima das entradas' : 'Entradas acima das saídas'}
          </span>
        </div>

        <button
          type="button"
          className={`botao botao--secundario botao--sm ${styles.alternar}`}
          onClick={() => setMostrarMes(!mostrarMes)}
        >
          {mostrarMes ? 'Ver saldo geral' : 'Ver saldo do mês'}
        </button>

        {beneficios.length > 0 ? (
          <dl className={styles.beneficios} aria-label="Saldos de benefícios">
            {beneficios.map((beneficio) => (
              <div key={beneficio.rotulo} className={styles.beneficio}>
                <dt>{beneficio.rotulo}</dt>
                <dd className={['numero', beneficio.valor < 0 && styles.negativo].filter(Boolean).join(' ')}>
                  {formatarMoeda(beneficio.valor)}
                </dd>
              </div>
            ))}
          </dl>
        ) : null}
      </div>

      <img src="/assets/Coin.png" alt="Mascote DinControl" className={styles.mascote} />
    </section>
  )
}
