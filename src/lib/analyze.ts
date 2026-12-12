import type { CellSite, CommunicationRecord } from '../types'

export interface CounterpartStat {
  number: string
  count: number
  duration: number
  first: string
  last: string
}

export interface Summary {
  total: number
  voice: number
  sms: number
  data: number
  other: number
  mo: number
  mt: number
  totalDuration: number
  uniqueCounterparts: number
  uniqueHats: number
  first: string
  last: string
  byDay: Array<{ day: string; count: number; duration: number }>
  byHour: Array<{ hour: number; count: number }>
  topCounterparts: CounterpartStat[]
  byMsisdn: Array<{ msisdn: string; count: number; duration: number }>
}

export function summarize(records: CommunicationRecord[]): Summary {
  const sorted = [...records].sort((a, b) => a.start.localeCompare(b.start))
  const cp = new Map<string, CounterpartStat>()
  const byDay = new Map<string, { count: number; duration: number }>()
  const byHour = new Array(24).fill(0) as number[]
  const byMsisdn = new Map<string, { count: number; duration: number }>()
  let voice = 0, sms = 0, data = 0, other = 0, mo = 0, mt = 0, totalDuration = 0

  for (const r of sorted) {
    if (r.type === 'VOICE') voice++
    else if (r.type === 'SMS') sms++
    else if (r.type === 'DATA') data++
    else other++
    if (r.direction === 'MO' || r.direction === 'SMS-MO') mo++
    if (r.direction === 'MT' || r.direction === 'SMS-MT') mt++
    totalDuration += r.durationSec

    if (r.counterpart) {
      const cur = cp.get(r.counterpart) || { number: r.counterpart, count: 0, duration: 0, first: r.start, last: r.start }
      cur.count++
      cur.duration += r.durationSec
      if (r.start < cur.first) cur.first = r.start
      if (r.start > cur.last) cur.last = r.start
      cp.set(r.counterpart, cur)
    }
    const day = r.start.slice(0, 10)
    const d = byDay.get(day) || { count: 0, duration: 0 }
    d.count++
    d.duration += r.durationSec
    byDay.set(day, d)
    const hour = Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Istanbul', hour: '2-digit', hour12: false }).format(new Date(r.start)))
    if (hour >= 0 && hour < 24) byHour[hour]++

    if (r.msisdn) {
      const m = byMsisdn.get(r.msisdn) || { count: 0, duration: 0 }
      m.count++
      m.duration += r.durationSec
      byMsisdn.set(r.msisdn, m)
    }
  }

  const topCounterparts = [...cp.values()].sort((a, b) => b.count - a.count || b.duration - a.duration).slice(0, 15)

  return {
    total: sorted.length,
    voice, sms, data, other, mo, mt, totalDuration,
    uniqueCounterparts: cp.size,
    uniqueHats: byMsisdn.size,
    first: sorted[0]?.start || '',
    last: sorted[sorted.length - 1]?.start || '',
    byDay: [...byDay.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([day, v]) => ({ day, ...v })),
    byHour: byHour.map((count, hour) => ({ hour, count })),
    topCounterparts,
    byMsisdn: [...byMsisdn.entries()].sort((a, b) => b[1].count - a[1].count).map(([msisdn, v]) => ({ msisdn, ...v }))
  }
}

export interface NetworkLink {
  source: string
  target: string
  count: number
  duration: number
}

export function buildNetwork(records: CommunicationRecord[]): { links: NetworkLink[]; nodes: string[] } {
  const links = new Map<string, NetworkLink>()
  const nodes = new Set<string>()
  for (const r of records) {
    if (!r.counterpart) continue
    nodes.add(r.msisdn)
    nodes.add(r.counterpart)
    const key = [r.msisdn, r.counterpart].sort().join('|')
    const cur = links.get(key) || { source: r.msisdn, target: r.counterpart, count: 0, duration: 0 }
    cur.count++
    cur.duration += r.durationSec
    links.set(key, cur)
  }
  return {
    links: [...links.values()].sort((a, b) => b.count - a.count),
    nodes: [...nodes].sort()
  }
}

export interface ImeiGroup {
  imei: string
  imsi: string
  msisdn: string
  count: number
  first: string
  last: string
}

export function imeiGroups(records: CommunicationRecord[]): ImeiGroup[] {
  const map = new Map<string, ImeiGroup>()
  for (const r of records) {
    if (!r.imei) continue
    const key = `${r.imei}|${r.imsi}`
    const cur = map.get(key) || { imei: r.imei, imsi: r.imsi, msisdn: r.msisdn, count: 0, first: r.start, last: r.start }
    cur.count++
    if (r.start < cur.first) cur.first = r.start
    if (r.start > cur.last) cur.last = r.start
    map.set(key, cur)
  }
  return [...map.values()].sort((a, b) => a.first.localeCompare(b.first))
}

export interface CellPoint {
  cellId: string
  lac: string
  name?: string
  lat: number
  lon: number
  azimuth?: number
  count: number
  first: string
  last: string
}

export function cellPoints(records: CommunicationRecord[], cells: CellSite[]): { points: CellPoint[]; unmatched: string[] } {
  const index = new Map<string, CellSite>()
  for (const c of cells) {
    index.set(`${c.lac}-${c.cid}`, c)
    index.set(`${c.cid}`, c)
  }
  const map = new Map<string, CellPoint>()
  const unmatched = new Set<string>()
  for (const r of records) {
    if (!r.cellId) continue
    const site = index.get(`${r.lac}-${r.cellId}`) || index.get(`${r.cellId}`)
    if (!site) {
      unmatched.add(`${r.lac || '?'}-${r.cellId}`)
      continue
    }
    const key = `${site.lac}-${site.cid}`
    const cur = map.get(key) || {
      cellId: site.cid, lac: site.lac, name: site.name, lat: site.lat, lon: site.lon,
      azimuth: site.azimuth, count: 0, first: r.start, last: r.start
    }
    cur.count++
    if (r.start < cur.first) cur.first = r.start
    if (r.start > cur.last) cur.last = r.start
    map.set(key, cur)
  }
  return { points: [...map.values()].sort((a, b) => b.count - a.count), unmatched: [...unmatched] }
}

export interface Quality {
  missingCounterpart: number
  missingCell: number
  missingImei: number
  duplicates: number
  zeroDurationVoice: number
  uniqueDays: number
}

export function dataQuality(records: CommunicationRecord[]): Quality {
  const seen = new Set<string>()
  let duplicates = 0, missingCounterpart = 0, missingCell = 0, missingImei = 0, zeroDurationVoice = 0
  const days = new Set<string>()
  for (const r of records) {
    if (!r.counterpart) missingCounterpart++
    if (!r.cellId) missingCell++
    if (!r.imei) missingImei++
    if (r.type === 'VOICE' && r.durationSec === 0) zeroDurationVoice++
    days.add(r.start.slice(0, 10))
    const key = `${r.msisdn}|${r.counterpart}|${r.start}|${r.durationSec}|${r.type}`
    if (seen.has(key)) duplicates++
    else seen.add(key)
  }
  return { missingCounterpart, missingCell, missingImei, duplicates, zeroDurationVoice, uniqueDays: days.size }
}

export function coLocation(records: CommunicationRecord[]): Array<{ cellId: string; lac: string; hats: string[]; count: number; first: string; last: string }> {
  const map = new Map<string, { cellId: string; lac: string; hats: Set<string>; count: number; first: string; last: string }>()
  for (const r of records) {
    if (!r.cellId || !r.msisdn) continue
    const key = `${r.lac}-${r.cellId}`
    const cur = map.get(key) || { cellId: r.cellId, lac: r.lac, hats: new Set<string>(), count: 0, first: r.start, last: r.start }
    cur.hats.add(r.msisdn)
    cur.count++
    if (r.start < cur.first) cur.first = r.start
    if (r.start > cur.last) cur.last = r.start
    map.set(key, cur)
  }
  return [...map.values()]
    .filter((v) => v.hats.size > 1)
    .map((v) => ({ cellId: v.cellId, lac: v.lac, hats: [...v.hats].sort(), count: v.count, first: v.first, last: v.last }))
    .sort((a, b) => b.count - a.count)
}
