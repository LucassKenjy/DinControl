/**
 * Divide o valor total em parcelas, em centavos. Os centavos que sobram
 * vão para as primeiras parcelas (R$ 100 em 3x = 33,34 + 33,33 + 33,33),
 * igual ao servidor.
 */
export function dividirEmParcelas(valorTotal: number, quantidade: number): number[] {
  const totalCentavos = Math.round(valorTotal * 100)
  const base = Math.floor(totalCentavos / quantidade)
  const resto = totalCentavos - base * quantidade

  return Array.from({ length: quantidade }, (_, indice) => (base + (indice < resto ? 1 : 0)) / 100)
}

/**
 * Data da parcela `indice` (0 = primeira): mesmo dia nos meses seguintes,
 * limitado ao último dia do mês (31/01 → 28/02).
 */
export function dataDaParcela(primeira: Date, indice: number): Date {
  const ano = primeira.getFullYear()
  const mes = primeira.getMonth() + indice
  const ultimoDia = new Date(ano, mes + 1, 0).getDate()

  return new Date(ano, mes, Math.min(primeira.getDate(), ultimoDia), 12)
}
