import type { CommunicationRecord } from '../types'

export interface ReportCriteria {
  topCount: number
  nightStart: number
  nightEnd: number
  longCallSec: number
  /** Tüm alanları birebir aynı olan satırları tek kayıt say. */
  dedupeDuplicates: boolean
}

export const DEFAULT_CRITERIA: ReportCriteria = {
  topCount: 5,
  nightStart: 22,
  nightEnd: 7,
  longCallSec: 100,
  dedupeDuplicates: true
}

/** Birebir aynı satırlar tek kayıt sayıldığında rapor sayımları buna göre yapılır. */
export function dedupeActive(criteria: ReportCriteria): boolean {
  return criteria.dedupeDuplicates
}

export const MAX_TOP_COUNT = 50
export const NIGHT_TOP_COUNT = 10
export const NIGHT_EXCLUDE_TOP = 5
export const LONGEST_TOP_COUNT = 10

export interface CounterpartRow {
  number: string
  callCount: number
  smsCount: number
  totalDuration: number
  nightCount: number
  nightCallCount: number
  nightSmsCount: number
  nightDuration: number
  longCount: number
  first: string
  last: string
}

export interface BulguCounts {
  total: number
  voice: number
  sms: number
  data: number
  other: number
  night: number
  nightVoice: number
  nightSms: number
  long: number
}

export function bulguCounts(
  records: CommunicationRecord[],
  criteria: ReportCriteria,
  timeZone: string
): BulguCounts {
  let voice = 0
  let sms = 0
  let data = 0
  let other = 0
  let night = 0
  let nightVoice = 0
  let nightSms = 0
  let long = 0

  for (const record of records) {
    if (record.type === 'VOICE') {
      voice++
      if (criteria.longCallSec > 0 && record.durationSec > criteria.longCallSec) long++
    } else if (record.type === 'SMS') {
      sms++
    } else if (record.type === 'DATA') {
      data++
    } else {
      other++
    }
    if (
      (record.type === 'VOICE' || record.type === 'SMS') &&
      isNight(hourInZone(record.start, timeZone), criteria.nightStart, criteria.nightEnd)
    ) {
      night++
      if (record.type === 'VOICE') nightVoice++
      else nightSms++
    }
  }

  return { total: records.length, voice, sms, data, other, night, nightVoice, nightSms, long }
}

export function fmtHour(hour: number): string {
  return `${String(hour).padStart(2, '0')}:00`
}

const hourFormatters = new Map<string, Intl.DateTimeFormat>()

function hourInZone(iso: string, timeZone: string): number {
  let formatter = hourFormatters.get(timeZone)
  if (!formatter) {
    formatter = new Intl.DateTimeFormat('en-GB', { timeZone, hour: '2-digit', hourCycle: 'h23' })
    hourFormatters.set(timeZone, formatter)
  }
  return Number(formatter.format(new Date(iso)))
}

function isNight(hour: number, start: number, end: number): boolean {
  if (start === end) return false
  return start < end ? hour >= start && hour < end : hour >= start || hour < end
}

function aggregateCounterparts(
  records: CommunicationRecord[],
  criteria: ReportCriteria,
  timeZone: string
): CounterpartRow[] {
  const map = new Map<string, CounterpartRow>()

  for (const record of records) {
    if (!record.counterpart) continue
    const row = map.get(record.counterpart) ?? {
      number: record.counterpart,
      callCount: 0,
      smsCount: 0,
      totalDuration: 0,
      nightCount: 0,
      nightCallCount: 0,
      nightSmsCount: 0,
      nightDuration: 0,
      longCount: 0,
      first: record.start,
      last: record.start
    }

    const isVoice = record.type === 'VOICE'
    const isSms = record.type === 'SMS'
    if (isVoice) {
      row.callCount++
      if (criteria.longCallSec > 0 && record.durationSec > criteria.longCallSec) row.longCount++
    } else if (isSms) {
      row.smsCount++
    }
    if ((isVoice || isSms) && isNight(hourInZone(record.start, timeZone), criteria.nightStart, criteria.nightEnd)) {
      row.nightCount++
      if (isVoice) {
        row.nightCallCount++
        row.nightDuration += record.durationSec
      } else row.nightSmsCount++
    }
    row.totalDuration += record.durationSec
    if (record.start < row.first) row.first = record.start
    if (record.start > row.last) row.last = record.start
    map.set(record.counterpart, row)
  }

  return [...map.values()]
}

function sortedCounterparts(
  records: CommunicationRecord[],
  criteria: ReportCriteria,
  timeZone: string
): CounterpartRow[] {
  return aggregateCounterparts(records, criteria, timeZone).sort(
    (a, b) =>
      b.callCount - a.callCount ||
      b.totalDuration - a.totalDuration ||
      a.number.localeCompare(b.number)
  )
}

export function allCounterpartRows(
  records: CommunicationRecord[],
  criteria: ReportCriteria,
  timeZone: string
): CounterpartRow[] {
  return sortedCounterparts(records, criteria, timeZone)
}

export function nightCounterpartRows(
  records: CommunicationRecord[],
  criteria: ReportCriteria,
  timeZone: string
): CounterpartRow[] {
  return aggregateCounterparts(records, criteria, timeZone)
    .filter((row) => row.nightCount > 0)
    .sort(
      (a, b) =>
        b.nightCount - a.nightCount ||
        b.callCount - a.callCount ||
        b.totalDuration - a.totalDuration ||
        a.number.localeCompare(b.number)
    )
}

export function isNightRecord(
  record: CommunicationRecord,
  criteria: ReportCriteria,
  timeZone: string
): boolean {
  return (
    (record.type === 'VOICE' || record.type === 'SMS') &&
    isNight(hourInZone(record.start, timeZone), criteria.nightStart, criteria.nightEnd)
  )
}

export function topCounterpartRows(
  records: CommunicationRecord[],
  criteria: ReportCriteria,
  timeZone: string
): CounterpartRow[] {
  return sortedCounterparts(records, criteria, timeZone).slice(0, Math.max(1, Math.min(MAX_TOP_COUNT, criteria.topCount)))
}

/** Süresi en uzun sesli görüşmeler; eşitlikte önce başlayan gelir. */
export function longestVoiceRecords(
  records: CommunicationRecord[],
  limit = LONGEST_TOP_COUNT
): CommunicationRecord[] {
  return records
    .filter((record) => record.type === 'VOICE' && record.durationSec > 0)
    .sort((a, b) => b.durationSec - a.durationSec || a.start.localeCompare(b.start))
    .slice(0, Math.max(1, limit))
}

/** En çok görüşülen ilk N numara dışındaki tüm gece numaraları. */
export function nightRowsExcludingBusiest(
  records: CommunicationRecord[],
  criteria: ReportCriteria,
  timeZone: string
): CounterpartRow[] {
  const listed = new Set(
    sortedCounterparts(records, criteria, timeZone)
      .slice(0, NIGHT_EXCLUDE_TOP)
      .map((row) => row.number)
  )
  return nightCounterpartRows(records, criteria, timeZone).filter((row) => !listed.has(row.number))
}

export function topNightRows(
  records: CommunicationRecord[],
  criteria: ReportCriteria,
  timeZone: string
): CounterpartRow[] {
  return nightRowsExcludingBusiest(records, criteria, timeZone).slice(0, NIGHT_TOP_COUNT)
}
