import { describe, expect, it } from 'vitest'
import type { CommunicationRecord, EvidenceMeta } from '../types'
import { controlRows, dedupeRecords, duplicateGroups } from './importCheck'

function rec(part: Partial<CommunicationRecord>): CommunicationRecord {
  return {
    id: Math.random().toString(36).slice(2),
    msisdn: '05393836389',
    counterpart: '05321111111',
    direction: 'MO',
    type: 'VOICE',
    start: '2026-12-01T21:30:00.000Z',
    durationSec: 60,
    cellId: '',
    lac: '',
    mcc: '',
    mnc: '',
    imei: '',
    imsi: '',
    ip: '',
    port: '',
    roaming: false,
    sourceRow: 1,
    sourceFile: 'hat.pdf',
    ...part
  }
}

const evidence: EvidenceMeta = {
  id: 'e1',
  name: 'hat.pdf',
  size: 10,
  sha256: 'abc',
  importedAt: '2026-12-01T00:00:00.000Z',
  kind: 'pdf',
  declaredCount: 3,
  parsedRows: 2,
  skippedRows: [{ row: 5, reason: 'Tarih çözümlenemedi.', preview: '14 · 5393836389' }]
}

describe('duplicateGroups', () => {
  it('birebir aynı kayıtları gruplar', () => {
    const groups = duplicateGroups([
      rec({ id: 'a' }),
      rec({ id: 'b' }),
      rec({ id: 'c', durationSec: 61 })
    ])
    expect(groups).toHaveLength(1)
    expect(groups[0].count).toBe(2)
  })
})

describe('duplicateGroups', () => {
  it('SMS satırlarındaki tekrarları da bulur', () => {
    const sms = { direction: 'SMS-MO' as const, type: 'SMS' as const, durationSec: 0 }
    const groups = duplicateGroups([
      rec({ id: 'a', start: '2026-12-01T09:00:00.000Z', ...sms }),
      rec({ id: 'b', start: '2026-12-01T09:00:00.000Z', ...sms })
    ])
    expect(groups).toHaveLength(1)
    expect(groups[0].count).toBe(2)
    expect(groups[0].records[0].type).toBe('SMS')
  })
})

describe('dedupeRecords', () => {
  it('aynı dosyadaki tekrarı atar, farklı dosyadakini korur', () => {
    const records = [
      rec({ id: 'a', sourceFile: 'bir.xlsx' }),
      rec({ id: 'b', sourceFile: 'bir.xlsx' }),
      rec({ id: 'c', sourceFile: 'iki.xlsx' })
    ]
    expect(dedupeRecords(records).map((item) => item.id)).toEqual(['a', 'c'])
    expect(duplicateGroups(records)).toHaveLength(1)
  })
})

describe('controlRows', () => {
  it('özet, tekrar ve atlanan satırları üretir', () => {
    const rows = controlRows(
      [rec({ id: 'a', sourceRow: 7 }), rec({ id: 'b', sourceRow: 8 })],
      [evidence],
      { timeZone: 'Europe/Istanbul' }
    )

    expect(rows.summary).toEqual([['hat.pdf', '3', '2', '1', '1', '1']])
    expect(rows.hats).toHaveLength(1)
    expect(rows.hats[0].rows).toHaveLength(2)
    expect(rows.hats[0].files).toEqual(['hat.pdf'])
    expect(rows.hats[0].fileCount).toBe(1)
    expect(rows.hats[0].rows[0][0]).toBe('1')
    expect(rows.hats[0].rows[0][1]).toBe('hat.pdf')
    expect(rows.hats[0].rows[0][2]).toBe('Grup 1')
    expect(rows.hats[0].rows[0][3]).toBe('2')
    expect(rows.hats[0].rows.map((row) => row[4])).toEqual(['7', '8'])
    expect(rows.hats[0].groups).toBe(1)
    expect(rows.skipped).toEqual([['1', 'hat.pdf', '5', 'Tarih çözümlenemedi.', '14 · 5393836389']])
  })

  it('aynı adlı iki dosyayı kimliklerine göre ayırır', () => {
    const second: EvidenceMeta = { ...evidence, id: 'e2' }
    const rows = controlRows(
      [
        rec({ id: 'a', evidenceId: 'e1', sourceFile: 'hat.pdf' }),
        rec({ id: 'b', evidenceId: 'e2', sourceFile: 'hat.pdf' }),
        rec({ id: 'c', evidenceId: 'e2', sourceFile: 'hat.pdf' })
      ],
      [evidence, second],
      { timeZone: 'Europe/Istanbul' }
    )

    expect(rows.summary.map((row) => row[2])).toEqual(['1', '2'])
    expect(rows.summary.map((row) => row[3])).toEqual(['1', '1'])
    expect(rows.summary.map((row) => row[4])).toEqual(['0', '1'])
  })
})
