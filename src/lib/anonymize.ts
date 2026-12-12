import * as XLSX from 'xlsx'
import type { CommunicationRecord } from '../types'

/** Tarihler haftanın günü ve saat korunarak bu kadar gün geriye kaydırılır. */
export const DATE_SHIFT_DAYS = 364

export const ANON_HEADERS = ['KAYNAK', 'TIP', 'YÖN', 'ARAYAN', 'ARANAN', 'TARIH/SAAT', 'SÜRE']

export interface AnonymizedTable {
  headers: string[]
  rows: string[][]
  numberCount: number
}

const DIRECTION_TEXT: Record<string, string> = {
  MO: 'Giden',
  'SMS-MO': 'Giden',
  MT: 'Gelen',
  'SMS-MT': 'Gelen',
  DATA: 'Veri'
}

function tipOf(record: CommunicationRecord): string {
  if (record.tipCode) return record.tipCode
  if (record.type === 'VOICE') return record.direction === 'MT' ? '02' : record.direction === 'MO' ? '01' : '10'
  if (record.type === 'SMS') return record.direction === 'SMS-MT' ? '32' : record.direction === 'SMS-MO' ? '31' : '80'
  return ''
}

/** Numarayı sırayla takma numaraya çevirir; kısa numaralar kısa kalır. */
function pseudonymizer() {
  const map = new Map<string, string>()
  const anon = (raw: string): string => {
    const key = (raw || '').trim()
    if (!key) return ''
    const known = map.get(key)
    if (known) return known
    const digits = key.replace(/\D/g, '')
    const sequence = map.size + 1
    const value =
      digits.length >= 10
        ? `05${String(sequence).padStart(9, '0')}`
        : `9${String(sequence).padStart(Math.max(digits.length - 1, 2), '0')}`
    map.set(key, value)
    return value
  }
  return { anon, size: () => map.size }
}

function shiftDate(value: string, days: number): Date {
  return new Date(new Date(value).getTime() - days * 86400000)
}

function formatDate(value: Date, timeZone: string): string {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone,
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23'
  }).formatToParts(value)
  const get = (type: string) => parts.find((part) => part.type === type)?.value ?? '00'
  return `${get('day')}/${get('month')}/${get('year')} ${get('hour')}:${get('minute')}:${get('second')}`
}

/**
 * Kayıtları paylaşılabilir hâle getirir: numaralar takma numaraya çevrilir,
 * tarihler sabit gün kadar kaydırılır, IMEI/IMSI/hücre/IP alanları çıkarılır.
 */
export function anonymizedTable(
  records: CommunicationRecord[],
  opts: { timeZone: string; dateShiftDays?: number }
): AnonymizedTable {
  const days = opts.dateShiftDays ?? DATE_SHIFT_DAYS
  const { anon, size } = pseudonymizer()
  const sources = new Map<string, string>()
  const sourceName = (name: string): string => {
    const key = name || 'Dosya'
    const known = sources.get(key)
    if (known) return known
    const value = `Dosya-${sources.size + 1}`
    sources.set(key, value)
    return value
  }

  const rows = records.map((record) => {
    const incoming = record.direction === 'MT' || record.direction === 'SMS-MT'
    const caller = incoming ? record.counterpart : record.msisdn
    const callee = incoming ? record.msisdn : record.counterpart
    return [
      sourceName(record.sourceFile || ''),
      tipOf(record),
      DIRECTION_TEXT[record.direction] || '',
      anon(caller),
      anon(callee),
      formatDate(shiftDate(record.start, days), opts.timeZone),
      String(record.durationSec || 0)
    ]
  })

  return { headers: [...ANON_HEADERS], rows, numberCount: size() }
}

export function anonymizedWorkbook(records: CommunicationRecord[], opts: { timeZone: string }): Blob {
  const table = anonymizedTable(records, opts)
  const sheet = XLSX.utils.aoa_to_sheet([table.headers, ...table.rows])
  const book = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(book, sheet, 'Kayitlar')
  const data = XLSX.write(book, { bookType: 'xlsx', type: 'array' }) as ArrayBuffer
  return new Blob([data], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' })
}
