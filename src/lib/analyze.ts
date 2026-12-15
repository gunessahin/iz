import type { CommunicationRecord } from '../types'

export interface Summary {
  total: number
  voice: number
  sms: number
  data: number
  other: number
  totalDuration: number
  uniqueCounterparts: number
  uniqueHats: number
  first: string
  last: string
  byMsisdn: Array<{ msisdn: string; count: number; duration: number }>
}

/** Rapor metinleri için hafif özet; kayıtları tek kez tarar. */
export function summarize(records: CommunicationRecord[]): Summary {
  let first = ''
  let last = ''
  let voice = 0
  let sms = 0
  let data = 0
  let other = 0
  let totalDuration = 0
  const counterparts = new Set<string>()
  const byMsisdn = new Map<string, { count: number; duration: number }>()

  for (const record of records) {
    if (!first || record.start < first) first = record.start
    if (!last || record.start > last) last = record.start
    if (record.type === 'VOICE') voice++
    else if (record.type === 'SMS') sms++
    else if (record.type === 'DATA') data++
    else other++
    totalDuration += record.durationSec
    if (record.counterpart) counterparts.add(record.counterpart)
    if (record.msisdn) {
      const current = byMsisdn.get(record.msisdn) || { count: 0, duration: 0 }
      current.count++
      current.duration += record.durationSec
      byMsisdn.set(record.msisdn, current)
    }
  }

  return {
    total: records.length,
    voice,
    sms,
    data,
    other,
    totalDuration,
    uniqueCounterparts: counterparts.size,
    uniqueHats: byMsisdn.size,
    first,
    last,
    byMsisdn: [...byMsisdn.entries()]
      .sort((a, b) => b[1].count - a[1].count)
      .map(([msisdn, value]) => ({ msisdn, ...value }))
  }
}
