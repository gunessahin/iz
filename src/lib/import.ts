import type { CellSite, CommunicationRecord, ImportMapping, ImportOptions, ImportResult, ParsedTable, SkippedRow } from '../types'
import { classifyOperatorCode, newId, normalizeHeader, normalizeMsisdn, parseDateTime, parseDirection, parseDuration, parseRecordType } from './util'
import { autoMap } from './headers'
import { parseBuffer } from './parseTable'

export { autoMap } from './headers'

export async function parseFile(file: File, password?: string): Promise<ParsedTable> {
  const buffer = await file.arrayBuffer()
  if (typeof Worker === 'undefined') return parseBuffer(buffer, file.name, file.type, { password })
  return new Promise<ParsedTable>((resolve, reject) => {
    let worker: Worker
    try {
      worker = new Worker(new URL('../workers/import.worker.ts', import.meta.url), { type: 'module' })
    } catch {
      void parseBuffer(buffer, file.name, file.type, { password }).then(resolve, reject)
      return
    }
    const id = newId()
    const timer = setTimeout(() => {
      worker.terminate()
      reject(new Error('Dosya işleme zaman aşımına uğradı.'))
    }, 60000)
    worker.onmessage = (e: MessageEvent<{ id: string; ok: boolean; table?: ParsedTable; error?: string }>) => {
      if (e.data.id !== id) return
      clearTimeout(timer)
      worker.terminate()
      if (e.data.ok && e.data.table) resolve(e.data.table)
      else reject(new Error(e.data.error || 'Dosya okunamadı.'))
    }
    worker.onerror = (err) => {
      clearTimeout(timer)
      worker.terminate()
      reject(new Error(err.message || 'Dosya işleme hatası.'))
    }
    try {
      worker.postMessage({ id, buffer, name: file.name, type: file.type, password }, [buffer])
    } catch (err) {
      clearTimeout(timer)
      worker.terminate()
      reject(err)
    }
  })
}

const DATE_CELL = /^\d{1,4}[.\/-]\d{1,2}[.\/-]\d{1,4}/
const TIME_CELL = /^\d{1,2}:\d{2}/

function recoverDateTime(
  row: string[],
  headers: string[],
  mapping: ImportMapping,
  timezone: 'UTC' | 'UTC+3'
): { iso: string; error?: string } {
  const skip = new Set([mapping.duration, mapping.imei, mapping.imsi])
  const cells = headers
    .map((header, i) => ({ header, value: (row[i] || '').trim() }))
    .filter((cell) => cell.value && !skip.has(cell.header))
  const dates = cells.filter((cell) => DATE_CELL.test(cell.value)).map((cell) => cell.value)
  const times = cells.filter((cell) => TIME_CELL.test(cell.value)).map((cell) => cell.value)
  for (const date of dates) {
    for (const time of times) {
      const parsed = parseDateTime(date, time, timezone)
      if (parsed.iso) return parsed
    }
    const parsed = parseDateTime(date, '', timezone)
    if (parsed.iso) return parsed
  }
  return { iso: '', error: 'Tarih çözümlenemedi.' }
}

function digitsOnly(value: string): string {
  return (value || '').replace(/[^\d]/g, '')
}

function isPhoneLike(value: string): boolean {
  const digits = digitsOnly(value)
  return digits.length >= 7 && digits.length <= 15
}

function isCodeLike(value: string): boolean {
  const text = (value || '').trim()
  if (!text) return false
  if (/^\d{1,3}$/.test(text)) return true
  return /^(moc|mtc|mo|mt|sms-?mo|sms-?mt|gprs|data|wap|veri|ses|sms|mms|arama)$/i.test(text)
}

/** Süre hücresi kendi başına okunabiliyorsa onarım sırasında başka hücreye kaymaz. */
function isDurationValue(raw: string): boolean {
  const v = raw.trim()
  if (!v) return false
  if (/^\d{1,3}:\d{1,2}(:\d{1,2})?([.,]\d+)?$/.test(v)) return true
  if (/^\d[\d.,]*$/.test(v)) return true
  return parseDuration(v) > 0
}

/** Süre hücresi karşı taraf numarasıyla aynıysa sütun kaymıştır; süre sayılmaz. */
function isNumberEcho(value: string, ...numbers: string[]): boolean {
  const text = (value || '').trim()
  if (!/^\d+$/.test(text)) return false
  return numbers.some((number) => number && digitsOnly(number) === text)
}

function isDateOrTime(value: string): boolean {
  return DATE_CELL.test(value.trim()) || TIME_CELL.test(value.trim())
}

function isPhoneValue(value: string): boolean {
  return isPhoneLike(value) && !isDateOrTime(value)
}

/**
 * Başlık sırası veri sırasından farklı PDF'lerde (ör. ARAYAN/ARANAN/TİP)
 * alanları içeriklerine göre onarır: numara, kod ve süre hücrelerini bulur.
 */
function repairFields(
  row: string[],
  headers: string[],
  values: { msisdn: string; counterpart: string; typeRaw: string; durationRaw: string },
  guessDuration: boolean
): { msisdn: string; counterpart: string; typeRaw: string; durationRaw: string } {
  const cells = headers
    .map((header, i) => ({ header, value: (row[i] || '').trim() }))
    .filter((cell) => cell.value)
  // Bir hücreye iki değer birden düşebilir (ör. "14 5393836389"); numaralar
  // ayrı ayrı değerlendirilir.
  const phones = cells.flatMap((cell) => {
    const tokens = cell.value.split(/\s+/).filter((token) => token && isPhoneValue(token) && !isDateOrTime(token))
    if (tokens.length) return tokens.map((token) => normalizeMsisdn(token))
    return isPhoneValue(cell.value) && !isDateOrTime(cell.value) ? [normalizeMsisdn(cell.value)] : []
  })
  let { typeRaw, durationRaw } = values
  let msisdn = normalizeMsisdn(values.msisdn)
  let counterpart = normalizeMsisdn(values.counterpart)

  if (!isPhoneValue(values.msisdn)) {
    if (phones.length >= 2) {
      msisdn = phones[0]
      counterpart = phones[1]
    } else if (phones.length === 1) {
      msisdn = phones[0]
      if (counterpart === msisdn) counterpart = ''
    }
  } else if (!normalizeMsisdn(values.counterpart) || counterpart === msisdn) {
    counterpart = phones.find((phone) => phone !== msisdn) || ''
  }
  if (!isCodeLike(typeRaw)) {
    const code = cells
      .map((cell) => cell.value)
      .find((value) => normalizeMsisdn(value) !== msisdn && normalizeMsisdn(value) !== counterpart && !isDateOrTime(value) && classifyOperatorCode(value) !== null)
    if (code) typeRaw = code
  }
  if (guessDuration && !isDurationValue(durationRaw)) {
    // Sütun kayması olduğunda süre, tarih ya da yönlendirme hücresine düşebilir;
    // satırdaki son kısa sayı süredir. TİP kodu (ör. 14/90) aday sayılmaz.
    const numeric = cells
      .map((cell) => cell.value)
      .filter((value) => value !== typeRaw && normalizeMsisdn(value) !== msisdn && normalizeMsisdn(value) !== counterpart && !isDateOrTime(value) && /^\d{1,5}$/.test(value) && Number(value) <= 86400)
    const candidate = numeric[numeric.length - 1]
    if (candidate) durationRaw = candidate
  }
  return { msisdn, counterpart, typeRaw, durationRaw }
}

function findTimeCell(row: string[], headers: string[], mapping: ImportMapping): string {
  const skip = new Set([mapping.duration, mapping.imei, mapping.imsi])
  const found = headers
    .map((header, i) => ({ header, value: (row[i] || '').trim() }))
    .find((cell) => cell.value && !skip.has(cell.header) && TIME_CELL.test(cell.value))
  return found?.value || ''
}

function valueOf(row: string[], headers: string[], column: string): string {
  if (!column) return ''
  const idx = headers.indexOf(column)
  return idx >= 0 ? (row[idx] || '').trim() : ''
}

/** Yönü bilinmeyen (10/30 gibi) kayıtlarda hattı, yönü bilinen kayıtlardan çıkarır. */
function resolveUnknownDirections(records: CommunicationRecord[]): void {
  const lineCounts = new Map<string, number>()
  for (const record of records) {
    if (record.direction === 'UNKNOWN' || !record.msisdn) continue
    lineCounts.set(record.msisdn, (lineCounts.get(record.msisdn) || 0) + 1)
  }
  const [line] = [...lineCounts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0] ?? []
  if (!line) return
  for (const record of records) {
    if (record.direction !== 'UNKNOWN') continue
    if (record.counterpart === line && record.msisdn !== line) {
      record.counterpart = record.msisdn
      record.msisdn = line
    }
  }
}

export function normalizeTable(table: ParsedTable, mapping: ImportMapping, opts: ImportOptions): ImportResult {
  const records: CommunicationRecord[] = []
  const issues: string[] = []
  const skippedRows: SkippedRow[] = []
  let skipped = 0
  table.rows.forEach((row, i) => {
    const msisdn = normalizeMsisdn(valueOf(row, table.headers, mapping.msisdn))
    const dateRaw = valueOf(row, table.headers, mapping.date)
    const timeRaw = valueOf(row, table.headers, mapping.time)
    if (!msisdn && !dateRaw && !timeRaw) { skipped++; return }
    let dt = parseDateTime(dateRaw, timeRaw, opts.timezone)
    if (dt.iso && !timeRaw) {
      const extraTime = findTimeCell(row, table.headers, mapping)
      if (extraTime) dt = parseDateTime(dateRaw, extraTime, opts.timezone)
    }
    if (!dt.iso) dt = recoverDateTime(row, table.headers, mapping, opts.timezone)
    if (!dt.iso) {
      const seen = [dateRaw, timeRaw].map((value) => (value || '').trim()).filter(Boolean).join(' ')
      const reason = seen
        ? `Tarih çözümlenemedi. Bulunan tarih/saat metni: "${seen}"`
        : 'Tarih/saat hücresi boş.'
      if (issues.length < 40) issues.push(`Satır ${i + 2}: ${reason}`)
      if (skippedRows.length < 200) {
        const raw = row
          .map((cell) => String(cell || '').trim())
          .filter(Boolean)
          .join(' · ')
        skippedRows.push({ row: i + 2, reason, preview: raw.slice(0, 160), raw })
      }
      skipped++
      return
    }
    const directionRaw = valueOf(row, table.headers, mapping.direction)
    // Tarih/süre sütunları kaymışsa (tarih hücresinde tarih yok) süre de yanlış
    // sütundadır; SMS dışı kayıtlarda süreyi satırın içinden kurtarırız.
    const shiftedColumns =
      !isDateOrTime(dateRaw) && !isDateOrTime(timeRaw) && parseRecordType(directionRaw, valueOf(row, table.headers, mapping.type)) !== 'SMS'
    const counterpartRaw = valueOf(row, table.headers, mapping.counterpart)
    const durationCell = valueOf(row, table.headers, mapping.duration)
    const durationRaw = isNumberEcho(durationCell, counterpartRaw, msisdn) ? '' : durationCell
    const typeCellRaw = valueOf(row, table.headers, mapping.type)
    const repaired = repairFields(row, table.headers, {
      msisdn,
      counterpart: counterpartRaw,
      typeRaw: typeCellRaw,
      durationRaw
    }, !mapping.duration || shiftedColumns)
    const typeRaw = repaired.typeRaw
    const direction = parseDirection(directionRaw || typeRaw)
    const lineNumber = normalizeMsisdn(repaired.msisdn)
    const otherNumber = normalizeMsisdn(repaired.counterpart)
    // Gelen (MT) kayıtta aranan numara hattın kendisidir; karşı taraf arayandır.
    const incoming = direction === 'MT' || direction === 'SMS-MT'
    const swap = incoming && otherNumber && lineNumber && otherNumber !== lineNumber
    records.push({
      id: newId(),
      msisdn: swap ? otherNumber : lineNumber,
      counterpart: swap ? lineNumber : otherNumber,
      direction,
      type: parseRecordType(directionRaw, typeRaw),
      start: dt.iso,
      durationSec: parseDuration(repaired.durationRaw),
      tipCode: /^\d{1,3}$/.test(typeRaw) ? typeRaw : '',
      cellId: valueOf(row, table.headers, mapping.cellId),
      lac: valueOf(row, table.headers, mapping.lac),
      mcc: '',
      mnc: '',
      imei: valueOf(row, table.headers, mapping.imei).replace(/[^\d]/g, ''),
      imsi: valueOf(row, table.headers, mapping.imsi).replace(/[^\d]/g, ''),
      ip: valueOf(row, table.headers, mapping.ip),
      port: valueOf(row, table.headers, mapping.port),
      roaming: false,
      sourceRow: i + 2,
      sourceFile: opts.sourceLabel,
      evidenceId: opts.evidenceId
    })
  })
  if (skipped) issues.unshift(`${skipped} satır çözümlenemediği için atlandı.`)
  resolveUnknownDirections(records)
  return { records, issues, skippedRows }
}

export function autoCellMap(headers: string[]): Record<string, string> {
  const targets: Record<string, string[]> = {
    cid: ['cellid', 'cid', 'hucre', 'bazid'],
    lac: ['lac', 'locationarea'],
    lat: ['enlem', 'lat', 'latitude'],
    lon: ['boylam', 'lon', 'lng', 'longitude'],
    azimuth: ['azimuth', 'azimut', 'yon', 'sektor'],
    name: ['ad', 'isim', 'bazadi', 'name'],
    mcc: ['mcc'],
    mnc: ['mnc']
  }
  const out: Record<string, string> = {}
  const used = new Set<string>()
  for (const [key, keys] of Object.entries(targets)) {
    let best = ''
    let bestScore = 0
    for (const h of headers) {
      if (used.has(h)) continue
      const n = normalizeHeader(h)
      let s = 0
      for (const k of keys) {
        if (n === k) s = Math.max(s, 100)
        else if (n.includes(k)) s = Math.max(s, 40)
      }
      if (s > bestScore) { bestScore = s; best = h }
    }
    out[key] = bestScore > 0 ? best : ''
    if (best) used.add(best)
  }
  return out
}

export function parseCellTable(table: ParsedTable): CellSite[] {
  const m = autoCellMap(table.headers)
  const cells: CellSite[] = []
  for (const row of table.rows) {
    const cid = valueOf(row, table.headers, m.cid)
    const lac = valueOf(row, table.headers, m.lac)
    const lat = Number(valueOf(row, table.headers, m.lat).replace(',', '.'))
    const lon = Number(valueOf(row, table.headers, m.lon).replace(',', '.'))
    if (!cid || !Number.isFinite(lat) || !Number.isFinite(lon)) continue
    const azRaw = valueOf(row, table.headers, m.azimuth)
    const az = azRaw ? Number(azRaw.replace(',', '.')) : undefined
    cells.push({
      cgi: `${lac}-${cid}`,
      mcc: valueOf(row, table.headers, m.mcc),
      mnc: valueOf(row, table.headers, m.mnc),
      lac,
      cid,
      lat,
      lon,
      azimuth: Number.isFinite(az) ? az : undefined,
      name: valueOf(row, table.headers, m.name) || undefined
    })
  }
  return cells
}
