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

export const HEATMAP_WIDTH = 664
export const HEATMAP_HEIGHT = 230

export function heatmapSvg(data: HeatmapData): string {
  const left = 82
  const cellW = 24
  const cellH = 26
  const top = 22
  const parts: string[] = [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${HEATMAP_WIDTH}" height="${HEATMAP_HEIGHT}" ` +
      `viewBox="0 0 ${HEATMAP_WIDTH} ${HEATMAP_HEIGHT}" font-family="Arial, Helvetica, sans-serif">`,
    `<rect width="${HEATMAP_WIDTH}" height="${HEATMAP_HEIGHT}" fill="#ffffff"/>`
  ]

  for (let hour = 0; hour < 24; hour++) {
    parts.push(
      `<text x="${left + hour * cellW + cellW / 2}" y="${top - 8}" font-size="9" fill="#5b6b7f" ` +
        `text-anchor="middle">${String(hour).padStart(2, '0')}</text>`
    )
  }

  DAY_LABELS.forEach((label, day) => {
    const y = top + day * cellH
    parts.push(
      `<text x="${left - 8}" y="${y + cellH - 8}" font-size="11" fill="#1b2430" text-anchor="end">${label}</text>`
    )
    for (let hour = 0; hour < 24; hour++) {
      const value = data.counts[day][hour]
      const level = heatLevel(value, data.max)
      const x = left + hour * cellW
      parts.push(`<rect x="${x}" y="${y}" width="${cellW - 1}" height="${cellH - 1}" fill="#${HEAT_FILLS[level]}"/>`)
      if (value > 0) {
        parts.push(
          `<text x="${x + (cellW - 1) / 2}" y="${y + cellH - 8}" font-size="10" ` +
            `fill="${level >= 3 ? '#ffffff' : '#1b2430'}" text-anchor="middle">${value}</text>`
        )
      }
    }
  })

  const legendY = top + cellH * 7 + 12
  parts.push(`<text x="${left}" y="${legendY + 9}" font-size="9" fill="#5b6b7f">Az</text>`)
  HEAT_FILLS.forEach((fill, index) => {
    parts.push(
      `<rect x="${left + 24 + index * 15}" y="${legendY}" width="13" height="11" fill="#${fill}" ` +
        `stroke="#dde3ec" stroke-width="0.5"/>`
    )
  })
  parts.push(
    `<text x="${left + 24 + HEAT_FILLS.length * 15 + 7}" y="${legendY + 9}" font-size="9" fill="#5b6b7f">Çok</text>`
  )
  parts.push('</svg>')
  return parts.join('')
}
