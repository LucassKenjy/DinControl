import { useId, useState } from 'react'
import { Icone } from './Icone'
import { chaveData } from '../../utils/formatters'
import styles from './MonthFilter.module.css'

const FORMATO_MES = /^(?!0000)\d{4}-(0[1-9]|1[0-2])$/

interface MonthFilterProps {
  mes: string
  onChange: (mes: string) => void
}

export function MonthFilter({ mes, onChange }: MonthFilterProps) {
  const campoId = useId()
  const [mesDigitado, setMesDigitado] = useState(mes)
  const periodo = new Date(`${mes}-01T12:00:00`).toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' })

  function voltarAoMesAtual() {
    selecionarMes(chaveData(new Date()).slice(0, 7))
  }

  function selecionarMes(valor: string) {
    setMesDigitado(valor)

    if (FORMATO_MES.test(valor)) {
      onChange(valor)
    }
  }

  function navegarMes(deslocamento: number) {
    const data = new Date(`${mes}-01T12:00:00Z`)
    data.setUTCMonth(data.getUTCMonth() + deslocamento)
    selecionarMes(data.toISOString().slice(0, 7))
  }

  return (
    <div className={styles.filtros}>
      <div className={styles.navegadorMes} role="group" aria-label="Mês de referência">
        <button type="button" className="entrada" aria-label="Mês anterior" disabled={mes === '0001-01'}
          onClick={() => navegarMes(-1)}>
          <Icone nome="seta-esquerda" />
        </button>
        <details className={styles.seletorMes}>
          <summary className="entrada" aria-label={`Escolher mês de referência: ${periodo}`}>
            <Icone nome="calendario" />
            <span aria-live="polite">{periodo.charAt(0).toUpperCase() + periodo.slice(1)}</span>
          </summary>
          <div className={styles.campoMes}>
            <label htmlFor={campoId} className="campo__rotulo">Mês de referência</label>
            <input id={campoId} className="entrada" type="month" placeholder="AAAA-MM"
              min="0001-01" max="9999-12" value={mesDigitado}
              onChange={(event) => selecionarMes(event.target.value)}
              onBlur={() => setMesDigitado(mes)} />
          </div>
        </details>
        <button type="button" className="entrada" aria-label="Próximo mês" disabled={mes === '9999-12'}
          onClick={() => navegarMes(1)}>
          <Icone nome="seta-direita" />
        </button>
      </div>
      <button type="button" className={`entrada ${styles.mesAtual}`}
        onClick={voltarAoMesAtual}>Mês atual</button>
    </div>
  )
}
