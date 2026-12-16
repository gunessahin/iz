import type { CommunicationRecord } from '../types'
import { sha256Hex } from './util'

/** Tarihler haftanın günü ve saat korunarak bu kadar gün geriye kaydırılır. */
export const DATE_SHIFT_DAYS = 364

export const ANON_HEADERS = ['KAYNAK', 'TIP', 'YÖN', 'ARAYAN', 'ARANAN', 'TARIH/SAAT', 'SÜRE']

/** Takma numaralar bu sabit tuzla üretilir; aynı numara her zaman aynı sonucu verir. */
const SALT = 'iz-anonim-v1'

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

function pseudonymFor(hash: string, digits: string, bump: bigint): string {
  const base = BigInt(`0x${hash.slice(0, 15)}`) + bump
  if (digits.length >= 10) {
    return `05${(base % 1000000000n).toString().padStart(9, '0')}`
  }
  const width = Math.max(digits.length - 1, 2)
  return `9${(base % 10n ** BigInt(width)).toString().padStart(width, '0')}`
}

/**
 * Karma (hash) tabanlı takma numara üretir: aynı numara hangi dosyada ve hangi
 * oturumda olursa olsun aynı sonucu alır, farklı numaralar çakışmaz.
 */
export async function buildPseudonyms(numbers: string[]): Promise<Map<string, string>> {
  const unique = [...new Set(numbers.filter(Boolean))]
  const hashed = await Promise.all(
    unique.map(async (number) => {
      const digits = number.replace(/\D/g, '')
      return { number, digits, hash: await sha256Hex(`${SALT}:${digits}`) }
    })
  )
  hashed.sort((a, b) => a.hash.localeCompare(b.hash) || a.number.localeCompare(b.number))

  const map = new Map<string, string>()
  const used = new Set<string>()
  for (const item of hashed) {
    let bump = 0n
    let pseudonym = pseudonymFor(item.hash, item.digits, bump)
    while (used.has(pseudonym)) {
      bump += 1n
      pseudonym = pseudonymFor(item.hash, item.digits, bump)
    }
    used.add(pseudonym)
    map.set(item.number, pseudonym)
  }
  return map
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
 * Kayıtları paylaşılabilir hâle getirir: numaralar deterministik takma numaraya
 * çevrilir, tarihler sabit gün kadar kaydırılır, IMEI/IMSI/hücre/IP çıkarılır.
 */
export async function anonymizedTable(
  records: CommunicationRecord[],
  opts: { timeZone: string; dateShiftDays?: number }
): Promise<AnonymizedTable> {
  const days = opts.dateShiftDays ?? DATE_SHIFT_DAYS
  const numbers = await buildPseudonyms(records.flatMap((record) => [record.msisdn, record.counterpart]))
  const anon = (value: string): string => numbers.get(value) || ''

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

  return { headers: [...ANON_HEADERS], rows, numberCount: numbers.size }
}

export async function anonymizedWorkbook(
  records: CommunicationRecord[],
  opts: { timeZone: string }
): Promise<Blob> {
  const table = await anonymizedTable(records, opts)
  const XLSX = await import('xlsx')
  const sheet = XLSX.utils.aoa_to_sheet([table.headers, ...table.rows])
  const book = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(book, sheet, 'Kayitlar')
  const data = XLSX.write(book, { bookType: 'xlsx', type: 'array' }) as ArrayBuffer
  return new Blob([data], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' })
}
