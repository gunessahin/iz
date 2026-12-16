import { describe, expect, it } from 'vitest'
import { extractDeclaredCountFromLines, extractDeclaredCountFromRows } from './declaredCount'
import { parseBuffer } from './parseTable'
import { parseTextTable } from './textTable'

describe('declaredCount', () => {
  it('Excel satırındaki bildirilen kayıt sayısını okur', () => {
    expect(
      extractDeclaredCountFromRows([
        ['ARAMA NO :', '05000002001'],
        ['TESPİT EDİLEN KAYIT SAYISI', '1.916'],
        [],
        ['Sıra', 'Tarih-zaman']
      ])
    ).toBe(1916)
  })

  it('farklı kayıt sayısı başlıklarını okur', () => {
    expect(extractDeclaredCountFromLines(['BİLDİRİLEN KAYIT SAYISI: 380'])).toBe(380)
    expect(extractDeclaredCountFromLines(['TOPLAM KAYIT', '42'])).toBe(42)
    expect(extractDeclaredCountFromLines(['KAYIT ADEDİ : 7'])).toBe(7)
  })

  it('başlık yoksa veya sayı yoksa boş döner', () => {
    expect(extractDeclaredCountFromLines(['TİP ARAYAN ARANAN', '14 500 000 00 01'])).toBeUndefined()
    expect(extractDeclaredCountFromLines(['TESPİT EDİLEN KAYIT SAYISI', 'Sıra Tarih-zaman'])).toBeUndefined()
  })

  it('CSV ve metin tablolarına kayıt sayısını taşır', async () => {
    const csv = new TextEncoder().encode(
      'TESPİT EDİLEN KAYIT SAYISI;380\nHat No;Tarih\n05000000001;01.12.2026'
    ).buffer
    expect((await parseBuffer(csv, 'x.csv', 'text/csv')).declaredCount).toBe(380)

    const text = [
      'TESPİT EDİLEN KAYIT SAYISI',
      '380',
      'TİP\tARAYAN\tARANAN\tTARİH/SAAT\tSÜRE',
      '14\t5001234567\t901234567890\t17/09/2023 08:34:49\t37'
    ].join('\n')
    expect(parseTextTable(text, 'tab', 'hat.pdf').declaredCount).toBe(380)
  })
})
