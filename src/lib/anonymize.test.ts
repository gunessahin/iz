import { describe, expect, it } from 'vitest'
import type { CommunicationRecord } from '../types'
import { ANON_HEADERS, DATE_SHIFT_DAYS, anonymizedTable } from './anonymize'
import { autoMap, normalizeTable } from './import'
import { DEFAULT_CRITERIA, allCounterpartRows } from './criteria'

function rec(part: Partial<CommunicationRecord> & { start: string }): CommunicationRecord {
  return {
    id: part.start + (part.counterpart || ''),
    msisdn: '05393836389',
    counterpart: '05321111111',
    direction: 'MO',
    type: 'VOICE',
    durationSec: 60,
    cellId: 'C001',
    lac: '1001',
    mcc: '286',
    mnc: '01',
    imei: '350000000000001',
    imsi: '286010000000001',
    ip: '10.0.0.1',
    port: '1234',
    roaming: false,
    sourceRow: 1,
    sourceFile: 'gercek-dosya.xlsx',
    ...part
  }
}

describe('anonymizedTable', () => {
  const records = [
    rec({ start: '2026-12-01T21:30:00.000Z', direction: 'MO' }),
    rec({ start: '2026-12-01T22:30:00.000Z', direction: 'MT', counterpart: '05322222222' }),
    rec({ start: '2026-12-02T05:00:00.000Z', direction: 'SMS-MO', type: 'SMS', durationSec: 0 }),
    rec({ start: '2026-12-02T06:00:00.000Z', counterpart: '7532', direction: 'UNKNOWN', tipCode: '10' })
  ]
  const table = anonymizedTable(records, { timeZone: 'Europe/Istanbul' })

  it('numaraları takma numaraya çevirir, kısa numarayı kısa bırakır', () => {
    const numbers = new Set(table.rows.flatMap((row) => [row[3], row[4]]).filter(Boolean))
    expect(numbers.size).toBe(4)
    for (const number of numbers) {
      expect(number.startsWith('05') || number.startsWith('9')).toBe(true)
      expect(number).not.toContain('53938')
    }
    expect(table.rows[0][3]).toBe(table.rows[2][3])
    expect(table.rows[3][4]).toHaveLength(4)
  })

  it('tarihleri kaydırır, saati ve sırayı korur', () => {
    expect(table.rows.map((row) => row[5])).toEqual([
      '03/12/2025 00:30:00',
      '03/12/2025 01:30:00',
      '03/12/2025 08:00:00',
      '03/12/2025 09:00:00'
    ])
    expect(DATE_SHIFT_DAYS).toBe(364)
  })

  it('kişisel alanları yazmaz', () => {
    const text = table.rows.flat().join(' ')
    for (const value of ['350000000000001', '286010000000001', '10.0.0.1', 'gercek-dosya', 'C001']) {
      expect(text).not.toContain(value)
    }
    expect(table.rows[0][0]).toBe('Dosya-1')
  })

  it('anonim dosya yeniden yüklenince aynı tabloları üretir', () => {
    const out = normalizeTable(
      { headers: table.headers, rows: table.rows, fileName: 'anonim.xlsx', sheetName: 'Kayitlar' },
      autoMap(table.headers),
      { timezone: 'UTC+3', sourceLabel: 'test' }
    )
    expect(out.records).toHaveLength(records.length)
    const top = allCounterpartRows(out.records, DEFAULT_CRITERIA, 'Europe/Istanbul')
    expect(top.map((row) => row.callCount)).toEqual([1, 1, 1])
    expect(table.headers).toEqual(ANON_HEADERS)
  })
})
