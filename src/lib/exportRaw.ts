import type { CommunicationRecord } from '../types'
import { fmtDateTime } from './util'

export const RAW_HEADERS = [
  'Dosya',
  'Kaynak satır',
  'Tarih/Saat',
  'Yön',
  'Tür',
  'Arayan',
  'Aranan',
  'Süre (sn)',
  'Hücre',
  'LAC',
  'IMEI',
  'IMSI',
  'IP',
  'Port',
  'Dolaşım'
]

const DIRECTION_TEXT: Record<string, string> = {
  MO: 'Giden',
  'SMS-MO': 'Giden',
  MT: 'Gelen',
  'SMS-MT': 'Gelen',
  DATA: 'Veri'
}

const TYPE_TEXT: Record<string, string> = {
  VOICE: 'Sesli',
  SMS: 'SMS',
  DATA: 'Veri',
  OTHER: 'Diğer'
}

/** Uygulamanın okuduğu ham kayıtları, düzenli bir Excel tablosu olarak verir. */
export function rawRows(records: CommunicationRecord[], timeZone: string): string[][] {
  return records.map((record) => [
    record.sourceFile || '',
    String(record.sourceRow || ''),
    fmtDateTime(record.start, timeZone),
    DIRECTION_TEXT[record.direction] || '',
    TYPE_TEXT[record.type] || '',
    record.msisdn,
    record.counterpart,
    String(record.durationSec || 0),
    record.cellId,
    record.lac,
    record.imei,
    record.imsi,
    record.ip,
    record.port,
    record.roaming ? 'Evet' : 'Hayır'
  ])
}

export async function rawWorkbook(records: CommunicationRecord[], opts: { timeZone: string }): Promise<Blob> {
  const XLSX = await import('xlsx')
  const sheet = XLSX.utils.aoa_to_sheet([RAW_HEADERS, ...rawRows(records, opts.timeZone)])
  const book = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(book, sheet, 'HamVeri')
  const data = XLSX.write(book, { bookType: 'xlsx', type: 'array' }) as ArrayBuffer
  return new Blob([data], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' })
}
