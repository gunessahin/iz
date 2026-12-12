import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import type { CommunicationRecord } from '../types'
import { DEFAULT_CRITERIA } from '../lib/criteria'
import { Findings } from './Findings'

function rec(part: Partial<CommunicationRecord> & { start: string }): CommunicationRecord {
  return {
    id: part.start + (part.sourceFile || ''),
    msisdn: '05321234567',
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

const records = [
  rec({ start: '2026-12-01T09:00:00.000Z', durationSec: 60, sourceFile: 'a.xlsx' }),
  rec({ start: '2026-12-01T21:30:00.000Z', durationSec: 240, sourceFile: 'a.xlsx' }),
  rec({ start: '2026-12-02T10:00:00.000Z', msisdn: '05421234567', type: 'SMS', sourceFile: 'b.xlsx' })
]

describe('Findings', () => {
  it('her dosya için hat başlığı ve analiz tablolarını gösterir', () => {
    render(<Findings records={records} criteria={DEFAULT_CRITERIA} timezone="UTC+3" onBack={() => {}} />)

    expect(screen.getByText('1. 0532 123 45 67 · Turkcell')).toBeTruthy()
    expect(screen.getByText('2. 0542 123 45 67 · Vodafone')).toBeTruthy()
    expect(screen.getByText('Kaynak dosya: a.xlsx')).toBeTruthy()
    expect(screen.getByText('Kaynak dosya: b.xlsx')).toBeTruthy()
    expect(screen.getAllByText('En çok görüşülen numaralar')).toHaveLength(2)
    expect(screen.getAllByText('Gece görüşmeleri (ilk 5 numara hariç)')).toHaveLength(2)
    expect(screen.getAllByText('En çok konuşma süresi olan 10 kayıt')).toHaveLength(2)
    expect(screen.getAllByRole('table').length).toBeGreaterThanOrEqual(8)
    expect(screen.getByText('Genel özet')).toBeTruthy()
  })

  it('dosya yokken yönlendirme gösterir', () => {
    render(<Findings records={[]} criteria={DEFAULT_CRITERIA} timezone="UTC" onBack={() => {}} />)

    expect(screen.getByText(/Henüz dosya yok/)).toBeTruthy()
  })
})
