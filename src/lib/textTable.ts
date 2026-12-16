import type { ParsedTable } from '../types'
import { extractDeclaredRangeFromLines } from './declaredRange'
import { autoMap, detectHeaderRow } from './headers'
import { classifyOperatorCode } from './util'

const DATE_CELL = /^\d{1,4}[.\/-]\d{1,2}[.\/-]\d{1,4}/
const TIME_CELL = /^\d{1,2}:\d{2}/

function isDateCell(value: string): boolean {
  return DATE_CELL.test(value.trim())
}

function isTimeCell(value: string): boolean {
  return TIME_CELL.test(value.trim())
}

function isPhoneCell(value: string): boolean {
  const digits = value.replace(/[^\d]/g, '')
  return digits.length >= 7 && digits.length <= 15 && !isDateCell(value) && !isTimeCell(value)
}

function isCodeCell(value: string): boolean {
  return /^\d{1,3}$/.test(value.trim()) || classifyOperatorCode(value) !== null
}

function isDurationCell(value: string): boolean {
  return /^\d{1,5}$/.test(value.trim()) && Number(value) <= 86400 && classifyOperatorCode(value) === null
}

function scoreAlignment(row: string[], headers: string[]): number {
  const mapping = autoMap(headers)
  const valueOf = (key: keyof typeof mapping): string => {
    const header = mapping[key]
    if (!header) return ''
    const index = headers.indexOf(header)
    return index >= 0 ? (row[index] || '') : ''
  }
  let score = 0
  if (isDateCell(valueOf('date')) || isTimeCell(valueOf('date'))) score += 5
  if (isPhoneCell(valueOf('msisdn'))) score += 3
  if (isPhoneCell(valueOf('counterpart'))) score += 3
  if (isDurationCell(valueOf('duration'))) score += 2
  if (isCodeCell(valueOf('type')) || isCodeCell(valueOf('direction'))) score += 2
  return score
}

/**
 * Eksik hücreli satırı başlığa hizalar. Boşluk satır sonunda olabileceği gibi
 * ortada da olabilir (ör. YÖNLENDİRME hücresi hiç yazılmamış); her konum denenir
 * ve tarih/süre/numara sütunlarına en iyi oturan yerleşim seçilir.
 */
function alignRow(row: string[], headers: string[], width: number): string[] {
  const padEnd = [...row, ...Array(Math.max(0, width - row.length)).fill('')]
  if (row.length >= width) return padEnd
  let best = padEnd
  let bestScore = scoreAlignment(padEnd, headers)
  for (let index = 0; index < row.length; index++) {
    const candidate = [...row.slice(0, index), '', ...row.slice(index)]
    while (candidate.length < width) candidate.push('')
    const score = scoreAlignment(candidate, headers)
    if (score > bestScore) {
      best = candidate
      bestScore = score
    }
  }
  return best
}

function rowKey(row: string[]): string {
  return row.map((cell) => cell.trim().toLocaleLowerCase('tr-TR')).join('|')
}

const DATE_ANY = /\d{1,4}[.\/-]\d{1,2}[.\/-]\d{1,4}/
const TIME_ANY = /\d{1,2}:\d{2}/

/** Veri satırı tarih ya da uzun bir numara taşır; açıklama/not satırları taşımaz. */
function looksLikeData(row: string[]): boolean {
  const text = row.join(' ')
  if (DATE_ANY.test(text) || TIME_ANY.test(text)) return true
  if (row.some((cell) => /\d{7,}/.test(cell))) return true
  const filled = row.filter((cell) => cell.trim().length > 0)
  return filled.length >= 2 && text.trim().length <= 60
}

function isFooterRow(row: string[]): boolean {
  const text = row.join(' ').replace(/\s+/g, ' ').trim()
  return /^(sayfa|page)\s*[:\-]?\s*\d+(\s*\/\s*\d+)?$/i.test(text)
    || /^\d+\s*\/\s*\d+$/.test(text)
    || /^[-–—]\s*\d+\s*[-–—]$/.test(text)
}

/** Tek hücreli açıklama satırlarını önceki satıra ekler; veri satırlarına dokunmaz. */
function mergeContinuations(rows: string[][]): string[][] {
  const out: string[][] = []
  for (const row of rows) {
    const nonEmpty = row.filter((cell) => cell.length > 0)
    if (out.length && nonEmpty.length === 1) {
      const value = nonEmpty[0]
      const isData = DATE_CELL.test(value) || TIME_CELL.test(value) || /^\d+([.,]\d+)?$/.test(value)
      if (!isData && !isFooterRow(row)) {
        const previous = out[out.length - 1]
        const lastIdx = previous.map((cell) => cell.length > 0).lastIndexOf(true)
        const previousLast = lastIdx >= 0 ? previous[lastIdx] : ''
        const previousIsData = DATE_CELL.test(previousLast) || TIME_CELL.test(previousLast) || /^\d+([.,]\d+)?$/.test(previousLast)
        if (lastIdx >= 0 && !previousIsData) {
          previous[lastIdx] = `${previous[lastIdx]} ${value}`.trim()
          continue
        }
      }
    }
    out.push([...row])
  }
  return out
}

function hasDateText(row: string[]): boolean {
  return row.some((cell) => DATE_ANY.test(cell) || TIME_ANY.test(cell))
}

function longNumberCount(row: string[]): number {
  return row.reduce((sum, cell) => sum + (cell.match(/\d{6,}/g) || []).length, 0)
}

/**
 * Tarih bir sayfanın sonunda, numaralar sonraki sayfanın başında kalırsa kayıt iki
 * satıra bölünür ve biri kaybolur. Tarihli satırdaki değerleri numaralı satırın boş
 * hücrelerine yerleştirerek birleştirir.
 */
function mergeSplitTableRows(rows: string[][]): { rows: string[][]; merged: number } {
  const out: string[][] = []
  let merged = 0
  for (const row of rows) {
    const previous = out[out.length - 1]
    if (previous) {
      const prevDate = hasDateText(previous)
      const prevNum = longNumberCount(previous) > 0
      const curDate = hasDateText(row)
      const curNum = longNumberCount(row) > 0
      const split = (prevDate && !prevNum && !curDate && curNum) || (!prevDate && prevNum && curDate && !curNum)
      if (split) {
        const base = prevDate && !prevNum ? [...row] : [...previous]
        const extras = (prevDate && !prevNum ? previous : row).filter((cell) => cell.trim())
        for (const extra of extras) {
          const emptyIdx = base.findIndex((cell) => !cell.trim())
          if (emptyIdx >= 0) base[emptyIdx] = extra
          else base.push(extra)
        }
        out[out.length - 1] = base
        merged++
        continue
      }
    }
    out.push([...row])
  }
  return { rows: out, merged }
}

export type TextDelimiter = 'auto' | 'tab' | 'semicolon' | 'comma' | 'whitespace'

export function guessDelimiter(lines: string[]): TextDelimiter {
  const sample = lines.filter((line) => line.trim()).slice(0, 25)
  const split = (line: string, delimiter: TextDelimiter): string[] => {
    if (delimiter === 'tab') return line.split('\t')
    if (delimiter === 'semicolon') return line.split(';')
    if (delimiter === 'comma') return line.split(',')
    return line.split(/\s{2,}|\t/)
  }
  const score = (delimiter: TextDelimiter): number => {
    const counts = new Map<number, number>()
    for (const line of sample) {
      if (line.length > 120) continue
      const columns = split(line, delimiter).filter((cell) => cell.trim()).length
      if (columns >= 2) counts.set(columns, (counts.get(columns) || 0) + 1)
    }
    let best = 0
    for (const [columns, occurrences] of counts) best = Math.max(best, columns * occurrences)
    return best
  }
  const candidates: TextDelimiter[] = ['tab', 'semicolon', 'comma', 'whitespace']
  let best: TextDelimiter = 'whitespace'
  let bestScore = 0
  for (const delimiter of candidates) {
    const value = score(delimiter)
    if (value > bestScore) {
      bestScore = value
      best = delimiter
    }
  }
  return bestScore > 0 ? best : 'whitespace'
}

export function parseTextTable(
  text: string,
  delimiter: TextDelimiter = 'auto',
  fileName = 'PDF/OCR'
): ParsedTable {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.replace(/\s+$/, ''))
    .filter((l) => l.trim().length > 0)
  if (!lines.length) throw new Error('Metin boş; ayrıştırılacak satır yok.')

  const delim = delimiter === 'auto' ? guessDelimiter(lines) : delimiter
  const hasMultiSpace = lines.some((l) => /\s{2,}|\t/.test(l))

  const split = (line: string): string[] => {
    if (delim === 'tab') return line.split('\t')
    if (delim === 'semicolon') return line.split(';')
    if (delim === 'comma') return line.split(',')
    if (delim === 'whitespace') return hasMultiSpace ? line.split(/\s{2,}|\t/) : line.split(/\s+/)
    return [line]
  }

  const rows = mergeContinuations(lines.map((l) => split(l).map((c) => c.trim())))
  const maxCols = Math.max(...rows.map((r) => r.length))
  const headerIdx = detectHeaderRow(rows)
  const headers = rows[headerIdx].map((h, i) => h || `Sütun ${i + 1}`)
  while (headers.length < maxCols) headers.push(`Sütun ${headers.length + 1}`)
  const headerKey = rowKey(rows[headerIdx])
  const dataRows = rows
    .slice(headerIdx + 1)
    .filter((r) => r.some((c) => c.length > 0) && rowKey(r) !== headerKey && !isFooterRow(r))
    .filter((r) => !(r.filter((c) => c.length > 0).length === 1 && r.join('').length > 120))
    .filter(looksLikeData)
  const splitRows = mergeSplitTableRows(dataRows)
  const padded = splitRows.rows.map((row) => alignRow(row, headers, maxCols))
  const declared = /TESP[İI]T\s+ED[İI]LEN\s+KAYIT\s+SAYISI[^\d]{0,40}(\d[\d.,]*)/i.exec(text)
  const declaredCount = declared ? Number(declared[1].replace(/[.,]/g, '')) : undefined
  return {
    headers,
    rows: padded,
    fileName,
    sheetName: 'Metin',
    declaredCount: Number.isFinite(declaredCount) ? declaredCount : undefined,
    declaredRange: extractDeclaredRangeFromLines(lines),
    mergedRows: splitRows.merged
  }
}
