import { describe, expect, it } from 'vitest'
import type { CommunicationRecord, RecordType } from '../types'
import { DEFAULT_CRITERIA, fmtHour, longestCallRows, topCounterpartRows, topNightRows } from './criteria'

let seq = 0

function rec(part: Partial<CommunicationRecord> & { counterpart: string; start: string }): CommunicationRecord {
  seq++
  return {
    id: `r${seq}`,
    msisdn: '05000000001',
    direction: 'MO',
    type: 'VOICE' as RecordType,
    durationSec: 0,
    cellId: '',
    lac: '',
    mcc: '286',
    mnc: '01',
    imei: '',
    imsi: '',
    ip: '',
    port: '',
    roaming: false,
    sourceRow: seq,
    ...part
  }
}

const TZ = 'Europe/Istanbul'

describe('topCounterpartRows', () => {
  it('aramaya göre sıralar ve istenen sayıda numara döndürür', () => {
    const records = [
      rec({ counterpart: 'A', start: '2026-12-01T06:00:00.000Z' }),
      rec({ counterpart: 'A', start: '2026-12-01T07:00:00.000Z' }),
      rec({ counterpart: 'A', start: '2026-12-01T08:00:00.000Z' }),
      rec({ counterpart: 'B', start: '2026-12-01T09:00:00.000Z' }),
      rec({ counterpart: 'B', start: '2026-12-01T10:00:00.000Z' }),
      rec({ counterpart: 'C', start: '2026-12-01T11:00:00.000Z' })
    ]
    const rows = topCounterpartRows(records, { ...DEFAULT_CRITERIA, topCount: 2 }, TZ)
    expect(rows.map((r) => r.number)).toEqual(['A', 'B'])
  })

  it('arama, SMS, süre ve ilk/son tarihi ayrı ayrı sayar', () => {
    const records = [
      rec({ counterpart: 'A', start: '2026-12-01T06:00:00.000Z', durationSec: 60 }),
      rec({ counterpart: 'A', start: '2026-12-03T09:30:00.000Z', durationSec: 600 }),
      rec({ counterpart: 'A', start: '2026-12-02T10:00:00.000Z', type: 'SMS', durationSec: 0 })
    ]
    const [row] = topCounterpartRows(records, DEFAULT_CRITERIA, TZ)
    expect(row.callCount).toBe(2)
    expect(row.smsCount).toBe(1)
    expect(row.totalDuration).toBe(660)
    expect(row.first).toBe('2026-12-01T06:00:00.000Z')
    expect(row.last).toBe('2026-12-03T09:30:00.000Z')
  })

  it('uzun görüşme eşiğini dahil ederek sayar', () => {
    const records = [
      rec({ counterpart: 'A', start: '2026-12-01T06:00:00.000Z', durationSec: 100 }),
      rec({ counterpart: 'A', start: '2026-12-01T07:00:00.000Z', durationSec: 99 }),
      rec({ counterpart: 'A', start: '2026-12-01T08:00:00.000Z', durationSec: 1200 })
    ]
    const [row] = topCounterpartRows(records, { ...DEFAULT_CRITERIA, longCallSec: 100 }, TZ)
    expect(row.longCount).toBe(2)
  })

  it('gece aralığını seçilen saat diliminde uygular', () => {
    const records = [
      rec({ counterpart: 'A', start: '2026-12-01T22:30:00.000Z' }),
      rec({ counterpart: 'A', start: '2026-12-01T03:30:00.000Z' }),
      rec({ counterpart: 'A', start: '2026-12-01T12:00:00.000Z' })
    ]
    const criteria = { ...DEFAULT_CRITERIA, nightStart: 0, nightEnd: 6 }
    expect(topCounterpartRows(records, criteria, TZ)[0].nightCount).toBe(1)
    expect(topCounterpartRows(records, criteria, 'UTC')[0].nightCount).toBe(1)
  })

  it('gece yarısını aşan aralığı destekler', () => {
    const records = [
      rec({ counterpart: 'A', start: '2026-12-01T20:00:00.000Z' }),
      rec({ counterpart: 'A', start: '2026-12-01T02:00:00.000Z' }),
      rec({ counterpart: 'A', start: '2026-12-01T12:00:00.000Z' })
    ]
    const [row] = topCounterpartRows(records, { ...DEFAULT_CRITERIA, nightStart: 22, nightEnd: 6 }, TZ)
    expect(row.nightCount).toBe(2)
  })

  it('gece sayımına SMS’i de katar, veriyi katmaz', () => {
    const records = [
      rec({ counterpart: 'A', start: '2026-12-01T21:00:00.000Z', type: 'SMS' }),
      rec({ counterpart: 'A', start: '2026-12-01T22:00:00.000Z', durationSec: 30 }),
      rec({ counterpart: 'A', start: '2026-12-01T23:00:00.000Z', type: 'DATA' })
    ]
    const [row] = topCounterpartRows(records, { ...DEFAULT_CRITERIA, nightStart: 0, nightEnd: 6 }, TZ)
    expect(row.nightCount).toBe(2)
  })

  it('sıralamada SMS sayısı belirleyici olmaz', () => {
    const records = [
      rec({ counterpart: 'A', start: '2026-12-01T06:00:00.000Z', durationSec: 10 }),
      rec({ counterpart: 'A', start: '2026-12-01T06:30:00.000Z', type: 'SMS' }),
      rec({ counterpart: 'A', start: '2026-12-01T07:00:00.000Z', type: 'SMS' }),
      rec({ counterpart: 'A', start: '2026-12-01T07:30:00.000Z', type: 'SMS' }),
      rec({ counterpart: 'B', start: '2026-12-01T08:00:00.000Z', durationSec: 30 })
    ]
    const rows = topCounterpartRows(records, DEFAULT_CRITERIA, TZ)
    expect(rows.map((r) => r.number)).toEqual(['B', 'A'])
    expect(rows[1].smsCount).toBe(3)
  })

  it('eşit aramada toplam süreye, sonra numaraya göre sıralar', () => {
    const records = [
      rec({ counterpart: 'B', start: '2026-12-01T06:00:00.000Z', durationSec: 30 }),
      rec({ counterpart: 'A', start: '2026-12-01T06:00:00.000Z', durationSec: 30 }),
      rec({ counterpart: 'C', start: '2026-12-01T06:00:00.000Z', durationSec: 90 })
    ]
    const rows = topCounterpartRows(records, DEFAULT_CRITERIA, TZ)
    expect(rows.map((r) => r.number)).toEqual(['C', 'A', 'B'])
  })

  it('karşı tarafı boş kayıtları atlar', () => {
    const records = [rec({ counterpart: '', start: '2026-12-01T06:00:00.000Z' })]
    expect(topCounterpartRows(records, DEFAULT_CRITERIA, TZ)).toEqual([])
  })
})

describe('topNightRows', () => {
  const topOnly = { ...DEFAULT_CRITERIA, topCount: 1 }

  it('ilk tabloda yer alan numarayı dışarıda bırakır', () => {
    const records = [
      rec({ counterpart: 'A', start: '2026-12-01T09:00:00.000Z' }),
      rec({ counterpart: 'A', start: '2026-12-01T21:00:00.000Z' }),
      rec({ counterpart: 'A', start: '2026-12-01T22:00:00.000Z' }),
      rec({ counterpart: 'B', start: '2026-12-01T21:00:00.000Z' }),
      rec({ counterpart: 'C', start: '2026-12-01T21:30:00.000Z' }),
      rec({ counterpart: 'C', start: '2026-12-01T22:30:00.000Z' })
    ]
    const first = topCounterpartRows(records, topOnly, TZ).map((r) => r.number)
    expect(first).toEqual(['A'])
    expect(topNightRows(records, topOnly, TZ).map((r) => r.number)).toEqual(['C', 'B'])
  })

  it('gece SMS’ini de sayar', () => {
    const records = [
      rec({ counterpart: 'T', start: '2026-12-01T09:00:00.000Z' }),
      rec({ counterpart: 'T', start: '2026-12-01T10:00:00.000Z' }),
      rec({ counterpart: 'A', start: '2026-12-01T21:00:00.000Z', durationSec: 20 }),
      rec({ counterpart: 'B', start: '2026-12-01T21:00:00.000Z', type: 'SMS' }),
      rec({ counterpart: 'B', start: '2026-12-01T21:30:00.000Z', type: 'SMS' })
    ]
    const rows = topNightRows(records, topOnly, TZ)
    expect(rows.map((r) => r.number)).toEqual(['B', 'A'])
    expect(rows[0].nightCount).toBe(2)
  })

  it('gece görüşmesi olmayan numarayı listelemez', () => {
    const records = [
      rec({ counterpart: 'T', start: '2026-12-01T09:00:00.000Z' }),
      rec({ counterpart: 'T', start: '2026-12-01T11:00:00.000Z' }),
      rec({ counterpart: 'A', start: '2026-12-01T10:00:00.000Z' })
    ]
    expect(topNightRows(records, topOnly, TZ)).toEqual([])
  })

  it('en fazla 10 numara döndürür', () => {
    const records = [
      rec({ counterpart: 'T', start: '2026-12-01T09:00:00.000Z' }),
      rec({ counterpart: 'T', start: '2026-12-01T10:00:00.000Z' }),
      ...Array.from({ length: 12 }, (_, i) =>
        rec({ counterpart: `N${String(i).padStart(2, '0')}`, start: `2026-12-01T21:${String(i).padStart(2, '0')}:00.000Z` })
      )
    ]
    expect(topNightRows(records, topOnly, TZ)).toHaveLength(10)
  })

  it('eşit gece sayısında aramaya, süreye, numaraya göre sıralar', () => {
    const records = [
      rec({ counterpart: 'T', start: '2026-12-01T09:00:00.000Z' }),
      rec({ counterpart: 'T', start: '2026-12-01T10:00:00.000Z' }),
      rec({ counterpart: 'T', start: '2026-12-01T11:00:00.000Z' }),
      rec({ counterpart: 'A', start: '2026-12-01T21:00:00.000Z', durationSec: 10 }),
      rec({ counterpart: 'B', start: '2026-12-01T21:00:00.000Z', durationSec: 90 }),
      rec({ counterpart: 'C', start: '2026-12-01T21:00:00.000Z', durationSec: 10 }),
      rec({ counterpart: 'C', start: '2026-12-01T21:30:00.000Z', durationSec: 10 })
    ]
    expect(topNightRows(records, topOnly, TZ).map((r) => r.number)).toEqual(['C', 'B', 'A'])
  })
})

describe('longestCallRows', () => {
  it('süresi en uzun sesli aramaları azalan sırada verir', () => {
    const records = [
      rec({ counterpart: 'A', start: '2026-12-01T10:00:00.000Z', durationSec: 60 }),
      rec({ counterpart: 'B', start: '2026-12-01T11:00:00.000Z', durationSec: 900 }),
      rec({ counterpart: 'C', start: '2026-12-01T12:00:00.000Z', durationSec: 300 })
    ]
    const rows = longestCallRows(records)
    expect(rows.map((r) => r.number)).toEqual(['B', 'C', 'A'])
    expect(rows[0]).toEqual({ number: 'B', start: '2026-12-01T11:00:00.000Z', durationSec: 900 })
  })

  it('SMS ve süresiz kaydı listelemez', () => {
    const records = [
      rec({ counterpart: 'A', start: '2026-12-01T10:00:00.000Z', durationSec: 60 }),
      rec({ counterpart: 'B', start: '2026-12-01T11:00:00.000Z', type: 'SMS' }),
      rec({ counterpart: 'C', start: '2026-12-01T12:00:00.000Z', durationSec: 0 })
    ]
    expect(longestCallRows(records).map((r) => r.number)).toEqual(['A'])
  })

  it('eşit sürede önce başlayanı üste alır', () => {
    const records = [
      rec({ counterpart: 'A', start: '2026-12-01T12:00:00.000Z', durationSec: 300 }),
      rec({ counterpart: 'B', start: '2026-12-01T10:00:00.000Z', durationSec: 300 })
    ]
    expect(longestCallRows(records).map((r) => r.number)).toEqual(['B', 'A'])
  })

  it('en fazla 10 görüşme döndürür', () => {
    const records = Array.from({ length: 14 }, (_, i) =>
      rec({ counterpart: `N${i}`, start: `2026-12-01T10:${String(i).padStart(2, '0')}:00.000Z`, durationSec: 100 + i })
    )
    const rows = longestCallRows(records)
    expect(rows).toHaveLength(10)
    expect(rows[0].durationSec).toBe(113)
  })
})

describe('fmtHour', () => {
  it('saati iki haneli yazar', () => {
    expect(fmtHour(0)).toBe('00:00')
    expect(fmtHour(6)).toBe('06:00')
    expect(fmtHour(23)).toBe('23:00')
  })
})

describe('DEFAULT_CRITERIA', () => {
  it('makul varsayılanlar taşır', () => {
    expect(DEFAULT_CRITERIA.topCount).toBe(10)
    expect(DEFAULT_CRITERIA.nightStart).toBe(22)
    expect(DEFAULT_CRITERIA.nightEnd).toBe(7)
    expect(DEFAULT_CRITERIA.longCallSec).toBe(100)
  })
})
