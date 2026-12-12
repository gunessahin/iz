import { describe, expect, it } from 'vitest'
import { detectDelimiter, parseBuffer, parseCsv } from './parseTable'

describe('parseTable', () => {
  it('noktalı virgül ayırıcısını algılar', () => {
    expect(detectDelimiter('A;B;C')).toBe(';')
    expect(detectDelimiter('A\tB\tC')).toBe('\t')
  })
  it('tırnaklı CSV alanlarını çözer', () => {
    expect(parseCsv('"A;B";C\n1;2', ';')).toEqual([['A;B', 'C'], ['1', '2']])
  })
  it('CSV buffer’ından tablo üretir', async () => {
    const buffer = new TextEncoder().encode('Hat No;Tarih\n05000000001;01.12.2026').buffer
    const table = await parseBuffer(buffer, 'x.csv', 'text/csv')
    expect(table.headers).toEqual(['Hat No', 'Tarih'])
    expect(table.rows).toEqual([['05000000001', '01.12.2026']])
  })
})
