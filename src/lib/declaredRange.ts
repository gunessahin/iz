import type { DeclaredRange } from '../types'
import { normalizeHeader } from './util'

const RANGE_LABELS = [
  'tariharaligi',
  'tariharalik',
  'sorgulanantariharaligi',
  'sorgulanantariharalik',
  'daterange',
  'queryperiod'
]

const DATE_WITH_OPTIONAL_TIME =
  /(\d{1,4}[.\/-]\d{1,2}[.\/-]\d{1,4})(?:\s+(\d{1,2}:\d{2}(?::\d{2})?))?/g

interface FoundDate {
  date: string
  time: string
}

function datesIn(text: string): FoundDate[] {
  return [...text.matchAll(DATE_WITH_OPTIONAL_TIME)].map((match) => ({
    date: match[1],
    time: match[2] || ''
  }))
}

function hasRangeLabel(line: string): boolean {
  const normalized = normalizeHeader(line)
  return RANGE_LABELS.some((label) => normalized.includes(label))
}

function toRange(dates: FoundDate[]): DeclaredRange | undefined {
  if (dates.length < 2) return undefined
  const [first, last] = dates
  return {
    start: first.time ? `${first.date} ${first.time}` : first.date,
    end: last.time ? `${last.date} ${last.time}` : last.date,
    hasTime: Boolean(first.time || last.time)
  }
}

/** "TARİH ARALIĞI", "SORGULANAN TARİH ARALIĞI" gibi başlıkların yanındaki iki tarihi okur. */
export function extractDeclaredRangeFromLines(lines: string[]): DeclaredRange | undefined {
  for (let index = 0; index < lines.length; index++) {
    if (!hasRangeLabel(lines[index])) continue
    const own = datesIn(lines[index])
    if (own.length >= 2) return toRange(own)
    if (own.length === 0) {
      const next = datesIn(lines[index + 1] || '')
      if (next.length >= 2) return toRange(next)
    }
  }
  return undefined
}

export function extractDeclaredRangeFromRows(rows: string[][]): DeclaredRange | undefined {
  return extractDeclaredRangeFromLines(rows.map((row) => row.join(' ')))
}
