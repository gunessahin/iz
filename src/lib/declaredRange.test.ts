import { describe, expect, it } from 'vitest'
import { extractDeclaredRangeFromLines, extractDeclaredRangeFromRows } from './declaredRange'
import { parseBuffer } from './parseTable'
import { parseTextTable } from './textTable'

describe('declaredRange', () => {
  it('Excel başlığındaki iki tarihi ayrı hücrelerden okur', () => {
    expect(
      extractDeclaredRangeFromRows([
        ['ARAMA NO :', '05000002001'],
        ['TARİH ARALIĞI :', '17/09/2023', '17/09/2025'],
        [],
        ['Sıra', 'Tarih-zaman']
      ])
    ).toEqual({ start: '17/09/2023', end: '17/09/2025', hasTime: false })
  })

  it('PDF metnindeki sorgulanan tarih aralığını saatleriyle okur', () => {
    expect(
      extractDeclaredRangeFromLines([
        'SORGULANAN TARIH ARALIGI 17/09/2023 00:00:00 - 17/09/2025 23:59:59',
        'TESPIT EDILEN KAYIT SAYISI 380'
      ])
    ).toEqual({
      start: '17/09/2023 00:00:00',
      end: '17/09/2025 23:59:59',
      hasTime: true
    })
  })

  it('başlık yoksa boş döner', () => {
    expect(extractDeclaredRangeFromLines(['TİP ARAYAN ARANAN', '14 500 000 00 01'])).toBeUndefined()
  })

  it('CSV ve metin tablolarına aralığı taşır', async () => {
    const csv = new TextEncoder().encode('TARİH ARALIĞI;17/09/2023;17/09/2025\nHat No;Tarih\n05000000001;01.12.2026').buffer
    expect((await parseBuffer(csv, 'x.csv', 'text/csv')).declaredRange).toEqual({
      start: '17/09/2023',
      end: '17/09/2025',
      hasTime: false
    })

    const text = [
      'SORGULANAN TARIH ARALIGI 17/09/2023 00:00:00 - 17/09/2025 23:59:59',
      'TİP\tARAYAN\tARANAN\tTARİH/SAAT\tSÜRE',
      '14\t5001234567\t901234567890\t17/09/2023 08:34:49\t37'
    ].join('\n')
    expect(parseTextTable(text, 'tab', 'hat.pdf').declaredRange).toEqual({
      start: '17/09/2023 00:00:00',
      end: '17/09/2025 23:59:59',
      hasTime: true
    })
  })
})
