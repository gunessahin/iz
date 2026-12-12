import type { CommunicationRecord } from '../types'

export const DAY_LABELS = ['Pazartesi', 'Salı', 'Çarşamba', 'Perşembe', 'Cuma', 'Cumartesi', 'Pazar']
export const HEAT_LEVELS = 4

const WEEKDAY_INDEX: Record<string, number> = {
  Mon: 0,
  Tue: 1,
  Wed: 2,
  Thu: 3,
  Fri: 4,
  Sat: 5,
  Sun: 6
}

export interface HeatmapData {
  counts: number[][]
  max: number
  total: number
  dayTotals: number[]
  hourTotals: number[]
}

function partsInZone(iso: string, timeZone: string): { day: number; hour: number } {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone,
    weekday: 'short',
    hour: '2-digit',
    hourCycle: 'h23'
  }).formatToParts(new Date(iso))
  const weekday = parts.find((part) => part.type === 'weekday')?.value || 'Mon'
  const hour = Number(parts.find((part) => part.type === 'hour')?.value || '0')
  return { day: WEEKDAY_INDEX[weekday] ?? 0, hour }
}

export function buildHeatmap(records: CommunicationRecord[], timeZone: string): HeatmapData {
  const counts = DAY_LABELS.map(() => Array.from({ length: 24 }, () => 0))
  let total = 0
  for (const record of records) {
    if (record.type !== 'VOICE') continue
    const { day, hour } = partsInZone(record.start, timeZone)
    counts[day][hour]++
    total++
  }
  const max = Math.max(...counts.flat())
  return {
    counts,
    max,
    total,
    dayTotals: counts.map((row) => row.reduce((sum, value) => sum + value, 0)),
    hourTotals: Array.from({ length: 24 }, (_, hour) => counts.reduce((sum, row) => sum + row[hour], 0))
  }
}

export function heatLevel(value: number, max: number): number {
  if (value <= 0 || max <= 0) return 0
  return Math.min(HEAT_LEVELS, Math.max(1, Math.ceil((value / max) * HEAT_LEVELS)))
}

export const HEAT_FILLS = ['F4F6F9', 'DBE6F2', 'B6CDE4', '7EA6C8', '3C6187']
