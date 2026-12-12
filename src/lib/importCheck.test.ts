import { describe, expect, it } from 'vitest'
import type { CommunicationRecord, EvidenceMeta } from '../types'
import * as XLSX from 'xlsx'
import { checkWorkbook, dedupeRecords, duplicateGroups } from './importCheck'

function readBlob(blob: Blob): Promise<ArrayBuffer> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result as ArrayBuffer)
    reader.onerror = () => reject(reader.error)
    reader.readAsArrayBuffer(blob)
  })
}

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

describe('checkWorkbook', () => {
  it('özet, tekrar ve atlanan sayfalarını üretir', async () => {
    const blob = checkWorkbook([rec({ id: 'a' }), rec({ id: 'b' })], [evidence], { timeZone: 'Europe/Istanbul' })
    const book = XLSX.read(await readBlob(blob), { type: 'array' })
    expect(book.SheetNames).toEqual(['Ozet', 'Tekrarlar', 'Atlanan'])

    const summary = XLSX.utils.sheet_to_json<string[]>(book.Sheets.Ozet, { header: 1 })
    expect(summary[1]).toEqual(['hat.pdf', '3', '2', '2', '1', '1'])

    const duplicates = XLSX.utils.sheet_to_json<string[]>(book.Sheets.Tekrarlar, { header: 1 })
    expect(duplicates).toHaveLength(3)
    expect(duplicates[1][1]).toBe('2')

    const skipped = XLSX.utils.sheet_to_json<string[]>(book.Sheets.Atlanan, { header: 1 })
    expect(skipped[1]).toEqual(['hat.pdf', '5', 'Tarih çözümlenemedi.', '14 · 5393836389'])
  })
})
