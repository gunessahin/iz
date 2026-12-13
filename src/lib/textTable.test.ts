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

describe('parseTextTable — bildirilen kayıt sayısı', () => {
  it('PDF başlığındaki kayıt sayısını okur', () => {
    const text = [
      'ARAMA DEĞERİ:\t\tMSISDN',
      'TESPİT EDİLEN KAYIT SAYISI\t\t1916',
      'TİP\tARAYAN\tARANAN\tTARİH/SAAT\tSÜRE',
      '14\t5001234567\t901234567890\t17/09/2023 08:34:49\t37',
      '90\t5001234567\t055512345678\t07/10/2023 12:15:12'
    ].join('\n')
    const table = parseTextTable(text, 'tab', 'hat.pdf')
    expect(table.declaredCount).toBe(1916)
    expect(table.rows).toHaveLength(2)
    expect(table.rows[1]).toEqual(['90', '5001234567', '055512345678', '07/10/2023 12:15:12', ''])
  })

  it('kayıt sayısı yazmayan dosyada boş kalır', () => {
    const text = 'TİP\tARAYAN\tARANAN\tTARİH/SAAT\tSÜRE\n14\t5001234567\t901234567890\t17/09/2023 08:34:49\t37'
    expect(parseTextTable(text, 'tab', 'x.txt').declaredCount).toBeUndefined()
  })
})

describe('parseTextTable — açıklama satırları', () => {
  it('tablo altındaki not satırlarını veri satırı saymaz', () => {
    const note =
      '************************\tBU arama SONUCUNDA KAYITLI DATA BULUNAMADI TİP kolonunda 10 ve 30 telefon, 80 ve 90 SMS, 25 ve 35 uluslararası dolaşım kayıtlarıdır.'
    const text = [
      'TİP\tARAYAN\tARANAN\tTARİH/SAAT\tSÜRE',
      '14\t5001234567\t901234567890\t17/09/2023 08:34:49\t37',
      note,
      'MMS detay'
    ].join('\n')
    const table = parseTextTable(text, 'tab', 'hat.pdf')
    expect(table.rows).toHaveLength(1)
    expect(table.rows[0][0]).toBe('14')
  })
})

describe('parseTextTable — bölünmüş kayıtlar', () => {
  it('tarih bir satırda, numaralar sonraki satırda kalırsa birleştirir', () => {
    const text = [
      'TİP\tARAYAN\tARANAN\tTARİH/SAAT\tSÜRE',
      '14\t5393836389\t05551234567\t17/09/2023 10:00:00\t20',
      '17/09/2023 10:05:00',
      '14\t5393836389\t05551234567\t\t25',
      '14\t5393836389\t05551234567\t17/09/2023 10:10:00\t30'
    ].join('\n')
    const table = parseTextTable(text, 'tab')
    expect(table.rows).toHaveLength(3)
    expect(table.mergedRows).toBe(1)
    expect(table.rows[1].join(' ')).toContain('17/09/2023 10:05:00')
    expect(table.rows[1].join(' ')).toContain('05551234567')
  })
})

describe('parseTextTable — eksik hücre', () => {
  it('ortadaki boş sütunu doğru yere koyar, süre sütununu korur', () => {
    const text = [
      'TİP\tARAYAN\tARANAN\tYÖNLENDİRME\tTARİH/SAAT\tSÜRE',
      '14\t5393836389\t905303129244\t27/09/2023 11:50:46\t16',
      '14\t5393836389\t905303129244\t27/09/2023 17:35:33\t61'
    ].join('\n')
    const table = parseTextTable(text, 'tab')
    expect(table.rows[0][3]).toBe('')
    expect(table.rows[0][4]).toBe('27/09/2023 11:50:46')
    expect(table.rows[0][5]).toBe('16')
  })
})
