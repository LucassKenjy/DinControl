import styles from './BalanceCard.module.css'
import { Icone } from '../ui/Icone'
import { formatarMoeda } from '../../utils/formatters'

export interface SaldoBeneficio {
  rotulo: string
  valor: number
}

interface BalanceCardProps {
  /** Saldo da conta / dinheiro, de todas as transações. */
  saldo: number
  /** Saldo da conta abaixo de zero. */
  negativo: boolean
  /** Saldos separados dos benefícios (VA/VR, vale-combustível...). */
  beneficios?: SaldoBeneficio[]
  className?: string
}

/** Destaque do saldo geral (todas as transações), com o mascote do DinControl. */
export function BalanceCard({ saldo, negativo, beneficios = [], className }: BalanceCardProps) {
  return (
    <section className={['cartao', styles.saldo, className].filter(Boolean).join(' ')}>
      <div className={styles.info}>
        <div className={styles.rotulo}>
          <Icone nome="carteira" />
          Saldo geral em conta
        </div>

        <div
          className={[styles.valor, saldo < 0 && styles.negativo, 'numero'].filter(Boolean).join(' ')}
          id="valorSaldo"
        >
          {formatarMoeda(saldo)}
        </div>

        <span className={`selo ${negativo ? 'selo--saida' : 'selo--entrada'}`} id="indicadorSaldo">
          <span className="ponto" />
          {negativo ? 'Saídas acima das entradas' : 'Entradas acima das saídas'}
        </span>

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
