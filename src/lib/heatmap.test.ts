import { describe, expect, it } from 'vitest'
import type { CommunicationRecord } from '../types'
import { DAY_LABELS, buildHeatmap, heatLevel } from './heatmap'

const TZ = 'Europe/Istanbul'

function rec(part: Partial<CommunicationRecord> & { start: string }): CommunicationRecord {
  return {
    id: part.start + (part.type || '') + (part.counterpart || ''),
    msisdn: '05000000001',
    counterpart: '05550000001',
    direction: 'MO',
    type: 'VOICE',
    durationSec: 30,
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

describe('buildHeatmap', () => {
  it('gün ve saati yerel saat dilimine göre sayar', () => {
    const data = buildHeatmap(
      [
        rec({ start: '2026-11-30T07:00:00.000Z' }),
        rec({ start: '2026-11-30T07:30:00.000Z' }),
        rec({ start: '2026-12-06T21:00:00.000Z' })
      ],
      TZ
    )
    expect(data.counts[0][10]).toBe(2)
    expect(data.counts[0][0]).toBe(1)
    expect(data.total).toBe(3)
  })

  it('Pazar gecesini pazartesiye taşır', () => {
    const data = buildHeatmap([rec({ start: '2026-12-06T21:30:00.000Z' })], TZ)
    expect(data.counts[0][0]).toBe(1)
    expect(data.counts[6][23]).toBe(0)
  })

  it('yalnızca sesli aramaları sayar', () => {
    const data = buildHeatmap(
      [
        rec({ start: '2026-11-30T07:00:00.000Z' }),
        rec({ start: '2026-11-30T07:00:00.000Z', type: 'SMS' }),
        rec({ start: '2026-11-30T07:00:00.000Z', type: 'DATA' })
      ],
      TZ
    )
    expect(data.total).toBe(1)
  })

  it('en yüksek hücreyi, gün ve saat toplamlarını verir', () => {
    const data = buildHeatmap(
      [
        rec({ start: '2026-11-30T07:00:00.000Z' }),
        rec({ start: '2026-11-30T07:10:00.000Z' }),
        rec({ start: '2026-11-30T07:20:00.000Z' }),
        rec({ start: '2026-12-01T09:00:00.000Z' })
      ],
      TZ
    )
    expect(data.max).toBe(3)
    expect(data.dayTotals[0]).toBe(3)
    expect(data.dayTotals[1]).toBe(1)
    expect(data.hourTotals[10]).toBe(3)
    expect(data.hourTotals[12]).toBe(1)
    expect(DAY_LABELS[0]).toBe('Pazartesi')
  })

  it('boş dosyada sıfır döndürür', () => {
    const data = buildHeatmap([], TZ)
    expect(data.max).toBe(0)
    expect(data.total).toBe(0)
  })
})

describe('heatLevel', () => {
  it('değeri dört kademeye böler', () => {
    expect(heatLevel(0, 10)).toBe(0)
    expect(heatLevel(1, 10)).toBe(1)
    expect(heatLevel(3, 10)).toBe(2)
    expect(heatLevel(6, 10)).toBe(3)
    expect(heatLevel(10, 10)).toBe(4)
  })

  it('en yüksek değer sıfırsa sıfır kademe verir', () => {
    expect(heatLevel(0, 0)).toBe(0)
  })
})
