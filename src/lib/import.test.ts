import { describe, expect, it } from 'vitest'
import type { ParsedTable } from '../types'
import { autoMap, normalizeTable, parseCellTable } from './import'

const headers = ['Hat No', 'Karşı Hat', 'Tarih', 'Saat', 'Süre (sn)', 'Yön', 'Tür', 'Cell ID', 'LAC', 'IMEI', 'IMSI', 'IP', 'Port']

const table: ParsedTable = {
  headers,
  rows: [
    ['05000000001', '05000000002', '01.12.2026', '07:07:43', '220', 'MT', 'SES', 'C001', '1001', '350000000000001', '286010000000001', '', ''],
    ['05000000002', '', '01.12.2026', '07:09:41', '0', 'DATA', 'VERI', 'C002', '1001', '350000000000002', '286010000000002', '100.64.1.2', '1234']
  ],
  fileName: 'test.csv',
  sheetName: 'Sayfa1'
}

describe('autoMap', () => {
  it('sütunları doğru eşler', () => {
    const m = autoMap(headers)
    expect(m.msisdn).toBe('Hat No')
    expect(m.counterpart).toBe('Karşı Hat')
    expect(m.date).toBe('Tarih')
    expect(m.time).toBe('Saat')
    expect(m.duration).toBe('Süre (sn)')
    expect(m.direction).toBe('Yön')
    expect(m.type).toBe('Tür')
    expect(m.cellId).toBe('Cell ID')
    expect(m.lac).toBe('LAC')
    expect(m.imei).toBe('IMEI')
    expect(m.imsi).toBe('IMSI')
    expect(m.ip).toBe('IP')
    expect(m.port).toBe('Port')
  })
})

describe('normalizeTable', () => {
  it('kayıtları normalize eder', () => {
    const m = autoMap(headers)
    const out = normalizeTable(table, m, { timezone: 'UTC+3', sourceLabel: 'test' })
    expect(out.records).toHaveLength(2)
    const first = out.records[0]
    expect(first.start).toBe('2026-12-01T04:07:43.000Z')
    expect(first.direction).toBe('MT')
    expect(first.type).toBe('VOICE')
    expect(first.durationSec).toBe(220)
    expect(first.imei).toBe('350000000000001')
    expect(first.cellId).toBe('C001')
    const second = out.records[1]
    expect(second.type).toBe('DATA')
    expect(second.ip).toBe('100.64.1.2')
  })

  it('süre HH:MM:SS yazılmışsa saniyeye çevirir, başka sütuna kaymaz', () => {
    const headers = ['Sıra', 'Tip', 'Arayan', 'Aranan', 'Tarih-zaman', 'Süre']
    const out = normalizeTable(
      {
        headers,
        rows: [['12', '01', '5000002001', '5000003001', '21/09/2023 13:01:37', '00:09:42']],
        fileName: 'sure.xlsx',
        sheetName: 'Sayfa1'
      },
      autoMap(headers),
      { timezone: 'UTC+3', sourceLabel: 'test' }
    )
    expect(out.records[0].durationSec).toBe(582)
  })

  it('binlik ayraçlı süreyi başka sütunla karıştırmaz', () => {
    const headers = ['Sıra', 'Tip', 'Arayan', 'Aranan', 'Tarih-zaman', 'Süre']
    const rows = [
      ['12', '01', '5000002001', '5000003001', '21/09/2023 13:01:37', '1.717,00'],
      ['13', '01', '5000002001', '5000003001', '22/09/2023 13:01:37', '582 sn']
    ]
    const out = normalizeTable(
      { headers, rows, fileName: 'sure.xlsx', sheetName: 'Sayfa1' },
      autoMap(headers),
      { timezone: 'UTC+3', sourceLabel: 'test' }
    )
    expect(out.records.map((record) => record.durationSec)).toEqual([1717, 582])
  })

  it('yönü bilinmeyen kodda karşı tarafı hat numarasından ayırır', () => {
    const headers = ['TIP', 'ARAYAN', 'ARANAN', 'YÖNLENDIRME', 'TARIH/SAAT', 'SÜRE']
    const rows = [
      ['01', '5393836389', '5321111111', '1', '28/08/2025 09:00:00', '120'],
      ['10', '5321111111', '5393836389', '1', '28/08/2025 10:00:00', '90'],
      ['10', '5322222222', '5393836389', '1', '28/08/2025 11:00:00', '60']
    ]
    const out = normalizeTable(
      { headers, rows, fileName: 'yon.xlsx', sheetName: 'Sayfa1' },
      autoMap(headers),
      { timezone: 'UTC+3', sourceLabel: 'test' }
    )
    expect(out.records.map((record) => [record.msisdn, record.counterpart])).toEqual([
      ['05393836389', '05321111111'],
      ['05393836389', '05321111111'],
      ['05393836389', '05322222222']
    ])
  })

  it('gelen kayıtta karşı taraf arayan numaradır', () => {
    const headers = ['TIP', 'ARAYAN', 'ARANAN', 'YÖNLENDIRME', 'TARIH/SAAT', 'SÜRE']
    const rows = [
      ['01', '5393836389', '5321111111', '1', '28/08/2025 23:10:00', '120'],
      ['02', '5321111111', '5393836389', '1', '28/08/2025 23:20:00', '90']
    ]
    const out = normalizeTable(
      { headers, rows, fileName: 'yon.xlsx', sheetName: 'Sayfa1' },
      autoMap(headers),
      { timezone: 'UTC+3', sourceLabel: 'test' }
    )
    expect(out.records.map((record) => [record.direction, record.msisdn, record.counterpart])).toEqual([
      ['MO', '05393836389', '05321111111'],
      ['MT', '05393836389', '05321111111']
    ])
  })

  it('süre sütunu boşsa başka sütundan süre uydurmaz', () => {
    const headers = ['TIP', 'ARAYAN', 'ARANAN', 'YÖNLENDIRME', 'TARIH/SAAT', 'SÜRE']
    const out = normalizeTable(
      {
        headers,
        rows: [
          ['14', '5393836389', '7532', '1', '28/08/2025 18:07:11', ''],
          ['01', '5393836389', '5321234567', '1', '28/08/2025 19:07:11', '582']
        ],
        fileName: 'yonlendirme.xlsx',
        sheetName: 'Sayfa1'
      },
      autoMap(headers),
      { timezone: 'UTC+3', sourceLabel: 'test' }
    )
    expect(out.records.map((record) => record.durationSec)).toEqual([0, 582])
    expect(out.records[0].counterpart).toBe('7532')
  })

  it('süre hücresi karşı numarayı tekrar ediyorsa süre saymaz', () => {
    const headers = ['Sıra', 'Arayan', 'Aranan', 'Tarih', 'Süre']
    const mapping = { ...autoMap(headers), duration: 'Aranan' }
    const out = normalizeTable(
      {
        headers,
        rows: [['14', '5393836389', '7532', '28/08/2025 18:07:11', '1']],
        fileName: 'kayma.xlsx',
        sheetName: 'Sayfa1'
      },
      mapping,
      { timezone: 'UTC+3', sourceLabel: 'test' }
    )
    expect(out.records[0].durationSec).toBe(0)
  })
})

describe('parseCellTable', () => {
  it('baz listesini okur', () => {
    const cells = parseCellTable({
      headers: ['Cell ID', 'LAC', 'Enlem', 'Boylam', 'Azimuth', 'Ad'],
      rows: [['C001', '1001', '39,9208', '32,8541', '0', 'Test']],
      fileName: 'baz.csv',
      sheetName: 'Baz'
    })
    expect(cells).toHaveLength(1)
    expect(cells[0].lat).toBeCloseTo(39.9208)
    expect(cells[0].lon).toBeCloseTo(32.8541)
    expect(cells[0].name).toBe('Test')
  })
})

describe('normalizeTable — atlanan satırlar', () => {
  it('okunamayan satırı numarası, nedeni ve içeriğiyle bildirir', () => {
    const broken: ParsedTable = {
      headers,
      rows: [
        ['05000000001', '05000000002', '01.12.2026', '07:07:43', '220', 'MO', 'SES', '', '', '', '', '', ''],
        ['05000000001', '05000000003', '—', '—', '10', 'MO', 'SES', '', '', '', '', '', '']
      ],
      fileName: 'bozuk.csv',
      sheetName: 'Sayfa1'
    }
    const out = normalizeTable(broken, autoMap(headers), { timezone: 'UTC+3', sourceLabel: 'bozuk.csv' })
    expect(out.records).toHaveLength(1)
    expect(out.skippedRows).toHaveLength(1)
    expect(out.skippedRows[0].row).toBe(3)
    expect(out.skippedRows[0].reason.length).toBeGreaterThan(0)
    expect(out.skippedRows[0].preview).toContain('05000000003')
  })
})

describe('normalizeTable — kayan sütunlar (PDF)', () => {
  const headers = ['TİP', 'ARAYAN', 'ARANAN', 'YÖNLENDİRME', 'TARİH/SAAT', 'SÜRE']
  const opts = { timezone: 'UTC+3' as const, sourceLabel: 'test' }
  const table = (rows: string[][]) => ({ headers, rows, fileName: 't', sheetName: 'S' })

  it('süre tarih sütununa kaymışsa süreyi satırdan kurtarır', () => {
    const out = normalizeTable(
      table([['14', '5393836389', '905303129244', '27/09/2023 11:50:46', '16', '']]),
      autoMap(headers),
      opts
    )
    expect(out.records).toHaveLength(1)
    expect(out.records[0].durationSec).toBe(16)
    expect(out.records[0].start.startsWith('2023-09-27')).toBe(true)
  })

  it('SMS kaydında TİP kodunu süre sanmaz', () => {
    const out = normalizeTable(
      table([['90', '5393836389', '905303129244', '27/09/2023 11:50:46', '', '']]),
      autoMap(headers),
      opts
    )
    expect(out.records).toHaveLength(1)
    expect(out.records[0].durationSec).toBe(0)
  })
})
