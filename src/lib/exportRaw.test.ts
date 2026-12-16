import { describe, expect, it } from 'vitest'
import * as XLSX from 'xlsx'
import type { CommunicationRecord } from '../types'
import { RAW_HEADERS, rawRows, rawWorkbook } from './exportRaw'

function readArrayBuffer(blob: Blob): Promise<ArrayBuffer> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result as ArrayBuffer)
    reader.onerror = () => reject(reader.error)
    reader.readAsArrayBuffer(blob)
  })
}

const record: CommunicationRecord = {
  id: 'a',
  msisdn: '05393836389',
  counterpart: '05321111111',
  direction: 'MT',
  type: 'VOICE',
  start: '2026-12-01T21:30:00.000Z',
  durationSec: 125,
  cellId: 'C001',
  lac: '1001',
  mcc: '286',
  mnc: '01',
  imei: '350000000000001',
  imsi: '286010000000001',
  ip: '10.0.0.1',
  port: '1234',
  roaming: true,
  sourceRow: 7,
  sourceFile: 'kayit.xlsx'
}

describe('rawRows', () => {
  it('ham kayıtları okunur sütunlarla verir', () => {
    expect(rawRows([record], 'Europe/Istanbul')).toEqual([
      [
        'kayit.xlsx',
        '7',
        '02.12.2026 00:30:00',
        'Gelen',
        'Sesli',
        '05393836389',
        '05321111111',
        '125',
        'C001',
        '1001',
        '350000000000001',
        '286010000000001',
        '10.0.0.1',
        '1234',
        'Evet'
      ]
    ])
  })

  it('Excel dosyası üretir', async () => {
    const blob = await rawWorkbook([record], { timeZone: 'Europe/Istanbul' })
    expect(blob.type).toContain('spreadsheetml')
    const book = XLSX.read(await readArrayBuffer(blob))
    const rows = XLSX.utils.sheet_to_json<string[]>(book.Sheets[book.SheetNames[0]], { header: 1 })
    expect(rows[0]).toEqual(RAW_HEADERS)
    expect(rows[1][5]).toBe('05393836389')
  })
})
