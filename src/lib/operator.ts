const BLOCKS: Array<[number, number, string]> = [
  [500, 509, 'Türk Telekom'],
  [516, 516, 'Turkcell'],
  [530, 539, 'Turkcell'],
  [540, 549, 'Vodafone'],
  [550, 559, 'Türk Telekom'],
  [561, 561, 'Turkcell']
]

export function normalizeMsisdn(value: string): string {
  const digits = value.replace(/\D/g, '')
  if (digits.length === 12 && digits.startsWith('90')) return `0${digits.slice(2)}`
  if (digits.length === 11 && digits.startsWith('0')) return digits
  if (digits.length === 10 && digits.startsWith('5')) return `0${digits}`
  return digits
}

export function operatorOf(value: string): string {
  const digits = normalizeMsisdn(value)
  if (!digits.startsWith('05') || digits.length !== 11) return 'Bilinmiyor'
  const prefix = Number(digits.slice(1, 4))
  return BLOCKS.find(([from, to]) => prefix >= from && prefix <= to)?.[2] ?? 'Bilinmiyor'
}

export function formatMsisdn(value: string): string {
  const digits = normalizeMsisdn(value)
  if (digits.length !== 11) return value
  return `${digits.slice(0, 4)} ${digits.slice(4, 7)} ${digits.slice(7, 9)} ${digits.slice(9)}`
}
