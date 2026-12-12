import { describe, expect, it } from 'vitest'
import { guessDelimiter, parseTextTable } from './textTable'

describe('parseTextTable', () => {
  it('sekme ile ayırır', () => {
    const t = parseTextTable('A\tB\tC\n1\t2\t3', 'tab', 'x')
    expect(t.headers).toEqual(['A', 'B', 'C'])
    expect(t.rows).toEqual([['1', '2', '3']])
  })
  it('noktalı virgül ile ayırır', () => {
    const t = parseTextTable('A;B;C\n1;2;3', 'semicolon', 'x')
    expect(t.headers).toEqual(['A', 'B', 'C'])
    expect(t.rows).toEqual([['1', '2', '3']])
  })
  it('çoklu boşluk ile ayırır', () => {
    const t = parseTextTable('A  B  C\n1  2  3', 'whitespace', 'x')
    expect(t.headers).toEqual(['A', 'B', 'C'])
    expect(t.rows).toEqual([['1', '2', '3']])
  })
  it('otomatik ayırıcı algılar', () => {
    expect(guessDelimiter(['A;B;C', '1;2;3'])).toBe('semicolon')
    expect(guessDelimiter(['A\tB\tC', '1\t2\t3'])).toBe('tab')
  })
  it('eksik sütunları boşla doldurur', () => {
    const t = parseTextTable('A;B;C\n1;2', 'semicolon', 'x')
    expect(t.rows[0]).toEqual(['1', '2', ''])
  })
  it('başlık öncesi metni atlar', () => {
    const t = parseTextTable('Rapor başlığı\nHat No\tTarih\tSüre\n05000000001\t01.12.2026\t220', 'tab', 'x')
    expect(t.headers).toEqual(['Hat No', 'Tarih', 'Süre'])
    expect(t.rows).toEqual([['05000000001', '01.12.2026', '220']])
  })
  it('boş metinde hata verir', () => {
    expect(() => parseTextTable('   ', 'auto')).toThrow()
  })
})
