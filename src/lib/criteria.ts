import type { CommunicationRecord } from '../types'

export interface ReportCriteria {
  topCount: number
  nightStart: number
  nightEnd: number
  longCallSec: number
}

export const DEFAULT_CRITERIA: ReportCriteria = {
  topCount: 10,
  nightStart: 0,
  nightEnd: 6,
  longCallSec: 300
}

export const MAX_TOP_COUNT = 50

export interface CounterpartRow {
  number: string
  callCount: number
  smsCount: number
  totalDuration: number
  nightCount: number
  longCount: number
  first: string
  last: string
}

export function fmtHour(hour: number): string {
  return `${String(hour).padStart(2, '0')}:00`
}

function hourInZone(iso: string, timeZone: string): number {
  return Number(
    new Intl.DateTimeFormat('en-GB', { timeZone, hour: '2-digit', hourCycle: 'h23' }).format(new Date(iso))
  )
}

function isNight(hour: number, start: number, end: number): boolean {
  if (start === end) return false
  return start < end ? hour >= start && hour < end : hour >= start || hour < end
}

export function topCounterpartRows(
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
      longCount: 0,
      first: record.start,
      last: record.start
    }

    const isVoice = record.type === 'VOICE'
    if (isVoice) {
      row.callCount++
      if (isNight(hourInZone(record.start, timeZone), criteria.nightStart, criteria.nightEnd)) row.nightCount++
      if (criteria.longCallSec > 0 && record.durationSec >= criteria.longCallSec) row.longCount++
    } else if (record.type === 'SMS') {
      row.smsCount++
    }
    row.totalDuration += record.durationSec
    if (record.start < row.first) row.first = record.start
    if (record.start > row.last) row.last = record.start
    map.set(record.counterpart, row)
  }

  return [...map.values()]
    .sort(
      (a, b) =>
        b.callCount - a.callCount ||
        b.smsCount - a.smsCount ||
        b.totalDuration - a.totalDuration ||
        a.number.localeCompare(b.number)
    )
    .slice(0, Math.max(1, criteria.topCount))
}
