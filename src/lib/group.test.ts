import { describe, expect, it } from 'vitest'
import type { CommunicationRecord } from '../types'
import { groupBySourceFile } from './group'

function rec(part: Partial<CommunicationRecord> & { start: string }): CommunicationRecord {
  return {
    id: part.start + (part.sourceFile || ''),
    msisdn: '05000000001',
    counterpart: '05551112233',
    direction: 'MO',
    type: 'VOICE',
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
    sourceRow: 1,
    ...part
  }
}

describe('groupBySourceFile', () => {
  it('kayıtları dosyaya göre ilk görülme sırasıyla gruplar', () => {
    const groups = groupBySourceFile([
      rec({ start: '2026-12-01T09:00:00.000Z', sourceFile: 'b.xlsx' }),
      rec({ start: '2026-12-01T10:00:00.000Z', sourceFile: 'a.xlsx' }),
      rec({ start: '2026-12-01T11:00:00.000Z', sourceFile: 'b.xlsx' })
    ])

    expect(groups.map((group) => group.name)).toEqual(['b.xlsx', 'a.xlsx'])
    expect(groups.map((group) => group.records.length)).toEqual([2, 1])
  })

  it('dosya bilgisi olmayan kayıtları tek grupta toplar', () => {
    const groups = groupBySourceFile([
      rec({ start: '2026-12-01T09:00:00.000Z' }),
      rec({ start: '2026-12-01T10:00:00.000Z' })
    ])

    expect(groups).toHaveLength(1)
    expect(groups[0].name).toBe('Dosya')
  })
})
