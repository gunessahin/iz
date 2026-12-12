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

const records = [
  rec({ start: '2026-12-01T21:30:00.000Z', direction: 'MO' }),
  rec({ start: '2026-12-01T22:30:00.000Z', direction: 'MT', counterpart: '05322222222' }),
  rec({ start: '2026-12-02T05:00:00.000Z', direction: 'SMS-MO', type: 'SMS', durationSec: 0 }),
  rec({ start: '2026-12-02T06:00:00.000Z', counterpart: '7532', direction: 'UNKNOWN', tipCode: '10' })
]

describe('anonymizedTable', () => {
  it('numaraları deterministik takma numaraya çevirir', async () => {
    const first = await anonymizedTable(records, { timeZone: 'Europe/Istanbul' })
    const second = await anonymizedTable(records, { timeZone: 'Europe/Istanbul' })
    expect(second.rows).toEqual(first.rows)
    expect(first.numberCount).toBe(4)

    const numbers = [...new Set(first.rows.flatMap((row) => [row[3], row[4]]).filter(Boolean))]
    expect(numbers).toHaveLength(4)
    for (const number of numbers) {
      expect(number).toMatch(/^05\d{9}$|^9\d{2,}$/)
      expect(number).not.toContain('53938')
    }
    expect(first.rows[0][3]).toBe(first.rows[2][3])
    expect(first.rows[3][4]).toHaveLength(4)
  })

  it('aynı numaraya farklı dosyalarda da aynı takma numarayı verir', async () => {
    const single = await anonymizedTable([rec({ start: '2026-12-01T21:30:00.000Z' })], {
      timeZone: 'Europe/Istanbul'
    })
    const many = await anonymizedTable(
      [
        rec({ start: '2026-12-01T21:30:00.000Z', sourceFile: 'a.xlsx' }),
        rec({ start: '2026-12-03T21:30:00.000Z', counterpart: '05399999999', sourceFile: 'b.xlsx' }),
        rec({ start: '2026-12-04T21:30:00.000Z', msisdn: '05398888888', counterpart: '05397777777', sourceFile: 'b.xlsx' })
      ],
      { timeZone: 'Europe/Istanbul' }
    )
    expect(many.rows[0][3]).toBe(single.rows[0][3])
    expect(many.rows[0][4]).toBe(single.rows[0][4])
  })

  it('tarihleri kaydırır, saati ve sırayı korur', async () => {
    const table = await anonymizedTable(records, { timeZone: 'Europe/Istanbul' })
    expect(table.rows.map((row) => row[5])).toEqual([
      '03/12/2025 00:30:00',
      '03/12/2025 01:30:00',
      '03/12/2025 08:00:00',
      '03/12/2025 09:00:00'
    ])
    expect(DATE_SHIFT_DAYS).toBe(364)
  })

  it('kişisel alanları yazmaz', async () => {
    const table = await anonymizedTable(records, { timeZone: 'Europe/Istanbul' })
    const text = table.rows.flat().join(' ')
    for (const value of ['350000000000001', '286010000000001', '10.0.0.1', 'gercek-dosya', 'C001']) {
      expect(text).not.toContain(value)
    }
    expect(table.rows[0][0]).toBe('Dosya-1')
    expect(table.headers).toEqual(ANON_HEADERS)
  })

  it('anonim dosya yeniden yüklenince aynı tabloları üretir', async () => {
    const table = await anonymizedTable(records, { timeZone: 'Europe/Istanbul' })
    const out = normalizeTable(
      { headers: table.headers, rows: table.rows, fileName: 'anonim.xlsx', sheetName: 'Kayitlar' },
      autoMap(table.headers),
      { timezone: 'UTC+3', sourceLabel: 'test' }
    )
    expect(out.records).toHaveLength(records.length)
    const top = allCounterpartRows(out.records, DEFAULT_CRITERIA, 'Europe/Istanbul')
    expect(top.map((row) => row.callCount)).toEqual([1, 1, 1])
  })
})
