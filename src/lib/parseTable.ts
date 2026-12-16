import type { ParsedTable } from '../types'
import { extractDeclaredCountFromRows } from './declaredCount'
import { extractDeclaredRangeFromRows } from './declaredRange'
import { detectHeaderRow } from './headers'

export function detectDelimiter(line: string): string {
  const counts: Array<[string, number]> = [
    [';', (line.match(/;/g) || []).length],
    ['\t', (line.match(/\t/g) || []).length],
    [',', (line.match(/,/g) || []).length]
  ]
  counts.sort((a, b) => b[1] - a[1])
  return counts[0][1] > 0 ? counts[0][0] : ','
}

/** Ayırıcıyı ilk 25 satırdan tahmin eder; ön bilgi satırları tek satırı bozamaz. */
export function detectDelimiterFromText(text: string): string {
  const lines = text.split(/\r?\n/).filter((line) => line.trim()).slice(0, 25)
  let best = ','
  let bestCount = 0
  for (const delimiter of ['\t', ';', ',']) {
    const count = lines.reduce((sum, line) => sum + (line.split(delimiter).length - 1), 0)
    if (count > bestCount) {
      bestCount = count
      best = delimiter
    }
  }
  return best
}

export function parseCsv(text: string, delim: string): string[][] {
  const rows: string[][] = []
  let row: string[] = []
  let field = ''
  let inQuotes = false
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') { field += '"'; i++ } else inQuotes = false
      } else field += ch
    } else if (ch === '"') {
      inQuotes = true
    } else if (ch === delim) {
      row.push(field); field = ''
    } else if (ch === '\n') {
      row.push(field); rows.push(row); row = []; field = ''
    } else if (ch !== '\r') {
      field += ch
    }
  }
  if (field !== '' || row.length) { row.push(field); rows.push(row) }
  return rows
}

function trimEmptyColumns(rows: string[][]): string[][] {
  let width = 0
  for (const row of rows) {
    for (let i = 0; i < row.length; i++) {
      if (row[i] !== '') width = Math.max(width, i + 1)
    }
  }
  return rows.map((row) => row.slice(0, width))
}

export type Container = 'zip' | 'ole2' | 'pdf' | 'text'

export function detectContainer(buffer: ArrayBuffer): Container {
  const bytes = new Uint8Array(buffer, 0, Math.min(buffer.byteLength, 8))
  if (bytes[0] === 0x50 && bytes[1] === 0x4b) return 'zip'
  if (bytes[0] === 0xd0 && bytes[1] === 0xcf && bytes[2] === 0x11 && bytes[3] === 0xe0) return 'ole2'
  if (bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46) return 'pdf'
  return 'text'
}

export const ENCRYPTED_FILE_MESSAGE =
  'Dosya parola korumalı (şifreli Excel). Açmak için dosya parolasını girin.'

export interface ParseOptions {
  password?: string
}

export function isEncryptedFileError(message: string): boolean {
  return /parola korumalı/i.test(message)
}

interface OfficeCrypto {
  decrypt(input: Uint8Array, options: { password: string }): Promise<Uint8Array>
  isEncrypted(input: Uint8Array): boolean
}

async function loadOfficeCrypto(): Promise<OfficeCrypto> {
  const { Buffer } = await import('buffer')
  const scope = globalThis as unknown as { Buffer?: typeof Buffer }
  if (!scope.Buffer) scope.Buffer = Buffer
  const mod = (await import('officecrypto-tool')) as unknown as OfficeCrypto & { default?: OfficeCrypto }
  return mod.default ?? mod
}

async function isOfficeEncrypted(buffer: ArrayBuffer): Promise<boolean> {
  try {
    const officeCrypto = await loadOfficeCrypto()
    return officeCrypto.isEncrypted(new Uint8Array(buffer))
  } catch {
    return false
  }
}

async function decryptOffice(buffer: ArrayBuffer, password: string): Promise<ArrayBuffer> {
  const officeCrypto = await loadOfficeCrypto()
  try {
    const decrypted = await officeCrypto.decrypt(new Uint8Array(buffer), { password })
    const bytes = new Uint8Array(decrypted)
    return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer
  } catch {
    throw new Error('Parola yanlış veya şifreli dosya açılamadı. Parolayı kontrol edin.')
  }
}

export async function parseBuffer(
  buffer: ArrayBuffer,
  name: string,
  type: string,
  options: ParseOptions = {}
): Promise<ParsedTable> {
  const container = detectContainer(buffer)
  if (container === 'pdf') {
    throw new Error('PDF dosyası bu adımda açılmaz; “PDF seç” veya “Görsel seç” ile içe aktarın.')
  }
  let data = buffer
  if (container === 'ole2' && (await isOfficeEncrypted(buffer))) {
    if (!options.password) throw new Error(ENCRYPTED_FILE_MESSAGE)
    data = await decryptOffice(buffer, options.password)
  }

  let rows: string[][]
  let sheetName: string
  if (/\.csv$/i.test(name) || type.includes('csv')) {
    const text = new TextDecoder('utf-8').decode(data).replace(/^\uFEFF/, '')
    rows = parseCsv(text, detectDelimiterFromText(text)).map((r) => r.map((c) => c.trim()))
    sheetName = 'CSV'
  } else {
    const XLSX = await import('xlsx')
    let wb
    try {
      wb = XLSX.read(new Uint8Array(data), { type: 'array', cellDates: true })
    } catch (err) {
      if (container === 'ole2') {
        throw new Error('Dosya eski veya şifreli Excel kabında. Parola korumalıysa çözüp yeniden yükleyin.')
      }
      throw err
    }
    sheetName = wb.SheetNames[0]
    if (!sheetName) throw new Error('Dosyada çalışma sayfası bulunamadı.')
    const ws = wb.Sheets[sheetName]
    const aoa = XLSX.utils.sheet_to_json<unknown[]>(ws, {
      header: 1, raw: false, defval: '', dateNF: 'dd.mm.yyyy'
    })
    rows = aoa.map((r) => (r as unknown[]).map((v) => (v == null ? '' : String(v).trim())))
  }

  rows = trimEmptyColumns(rows)
  const declaredRange = extractDeclaredRangeFromRows(rows)
  const declaredCount = extractDeclaredCountFromRows(rows)
  const headerIdx = detectHeaderRow(rows)
  if (headerIdx < 0) throw new Error('Dosyada veri bulunamadı.')
  const headers = rows[headerIdx].map((h, i) => h || `Sütun ${i + 1}`)
  const dataRows = rows.slice(headerIdx + 1).filter((r) => r.some((c) => c !== ''))
  return { headers, rows: dataRows, fileName: name, sheetName, declaredCount, declaredRange }
}
