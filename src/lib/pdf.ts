import type { PageStat, ParsedTable } from '../types'
import { parseTextTable, type TextDelimiter } from './textTable'
import { scoreHeaderRow } from './headers'

export interface ExtractResult {
  text: string
  /** Sayfa işaretleri eklenmiş metin (gözle kontrol ve indirme için). */
  rawText: string
  pages: number
  usedOcr: boolean
  pageStats: PageStat[]
}

const DATE_LINE = /\d{1,4}[.\/-]\d{1,2}[.\/-]\d{1,4}/
const TIME_LINE = /\d{1,2}:\d{2}/
const DATE_TIME_LINE = /\d{1,2}[.\/-]\d{1,2}[.\/-]\d{2,4}\s+\d{1,2}:\d{2}/
const INFO_LINE =
  /ARALI[ĞG]I|ARAMA KR[İI]TER[İI]|ARAMA DE[ĞG]ER[İI]|TESP[İI]T ED[İI]LEN|Zaman Dilimi|ARAMA T[İI]P[İI]|TESP[İI]T [ŞS]EKL[İI]/i
const DATE_TIME_TEXT = /\d{1,2}[.\/-]\d{1,2}[.\/-]\d{2,4}\s+\d{1,2}:\d{2}(:\d{2})?/

/** Tarih + saat içeren, dosya başlığı/lejant olmayan satır = veri satırı adayı. */
export function isDataLine(line: string): boolean {
  return DATE_TIME_LINE.test(line) && !INFO_LINE.test(line)
}

function pageStat(page: number, text: string): PageStat {
  const lines = text.split('\n').filter((line) => line.trim())
  const data = lines.filter((line) => isDataLine(line))
  return {
    page,
    lines: lines.length,
    withDate: lines.filter((line) => DATE_LINE.test(line)).length,
    withTime: lines.filter((line) => TIME_LINE.test(line)).length,
    dataLines: data.length,
    doubleLines: data.filter(
      (line) => (line.match(/\d{1,2}[.\/-]\d{1,2}[.\/-]\d{2,4}\s+\d{1,2}:\d{2}/g) || []).length > 1
    ).length,
    first: data.length ? (data[0].match(DATE_TIME_TEXT) || [''])[0] : '',
    last: data.length ? (data[data.length - 1].match(DATE_TIME_TEXT) || [''])[0] : ''
  }
}

function assetBase(): string {
  return new URL(import.meta.env.BASE_URL, window.location.href).href
}

interface PdfItem {
  str: string
  x: number
  y: number
}

const ROW_TOLERANCE = 2

function groupRows(items: PdfItem[]): PdfItem[][] {
  const sorted = [...items].sort((a, b) => b.y - a.y || a.x - b.x)
  const rows: PdfItem[][] = []
  for (const item of sorted) {
    const row = rows[rows.length - 1]
    const rowY = row ? row.reduce((sum, it) => sum + it.y, 0) / row.length : Number.NaN
    if (row && Math.abs(rowY - item.y) <= ROW_TOLERANCE) row.push(item)
    else rows.push([item])
  }
  return mergeSplitRows(splitMergedRecords(rows.map((row) => row.sort((a, b) => a.x - b.x))))
}

function isDateText(value: string): boolean {
  return /\d{1,4}[.\/-]\d{1,2}[.\/-]\d{1,4}/.test(value) || /\d{1,2}:\d{2}/.test(value)
}

function hasDateText(row: PdfItem[]): boolean {
  return row.some((item) => isDateText(item.str))
}

function hasNumberText(row: PdfItem[]): boolean {
  return row.some((item) => !isDateText(item.str) && item.str.replace(/\D/g, '').length >= 6)
}

/**
 * Bazı PDF'lerde aynı kaydın numaraları, tarihinden birkaç punto aşağı yazılır.
 * Bu satırlar ayrı satır gibi görünür; tarihli satırla birleştirilmezse kayıt
 * ya kaybolur ya da bir sonraki kayda kayar.
 */
const DATE_ITEM = /\d{1,4}[.\/-]\d{1,2}[.\/-]\d{1,4}/
const LONG_NUMBER = /\d{6,}/

/**
 * İki kayıt neredeyse aynı hizada yazıldığında tek satıra düşer ve biri kaybolur.
 * Satırda iki tarih ve en az iki uzun numara varsa kayıtları y konumuna göre ayırır.
 */
function splitMergedRecords(rows: PdfItem[][]): PdfItem[][] {
  const out: PdfItem[][] = []
  for (const row of rows) {
    const anchors = row.filter((item) => DATE_ITEM.test(item.str)).map((item) => item.y)
    const numbers = row.filter((item) => LONG_NUMBER.test(item.str)).length
    if (anchors.length < 2 || numbers < 2) {
      out.push(row)
      continue
    }
    const groups = new Map<number, PdfItem[]>()
    for (const item of row) {
      let best = anchors[0]
      let bestDist = Number.POSITIVE_INFINITY
      for (const anchor of anchors) {
        const distance = Math.abs(anchor - item.y)
        if (distance < bestDist) {
          bestDist = distance
          best = anchor
        }
      }
      const list = groups.get(best)
      if (list) list.push(item)
      else groups.set(best, [item])
    }
    for (const group of groups.values()) out.push(group.sort((a, b) => a.x - b.x))
  }
  return out
}

function mergeSplitRows(rows: PdfItem[][]): PdfItem[][] {
  const out: PdfItem[][] = []
  for (const row of rows) {
    const previous = out[out.length - 1]
    if (previous) {
      const previousHasDate = hasDateText(previous)
      const previousHasNumber = hasNumberText(previous)
      const rowHasDate = hasDateText(row)
      const rowHasNumber = hasNumberText(row)
      if ((previousHasDate && !previousHasNumber && rowHasNumber && !rowHasDate) ||
          (previousHasNumber && !previousHasDate && rowHasDate && !rowHasNumber)) {
        previous.push(...row)
        previous.sort((a, b) => a.x - b.x)
        continue
      }
    }
    out.push([...row])
  }
  return out
}

function clusterXs(items: PdfItem[], gap = 18): number[] {
  const xs = items.map((item) => item.x).sort((a, b) => a - b)
  const centers: number[] = []
  for (const x of xs) {
    const last = centers[centers.length - 1]
    if (last === undefined || Math.abs(x - last) > gap) centers.push(x)
    else centers[centers.length - 1] = (last + x) / 2
  }
  return centers
}

function buildCenters(header: PdfItem[], rows: PdfItem[][]): number[] {
  const centers = clusterXs(header)
  if (!centers.length) return clusterXs(rows.flat(), 28)
  // Başlık satırındaki boşluklardan doğan sütunları değil, tabloda sürekli
  // tekrar eden hizaları ekle; tek tük başlık/not satırları sütun açmasın.
  const threshold = Math.max(5, Math.ceil(rows.length * 0.2))
  const outside = new Map<number, { x: number; count: number }>()
  for (const row of rows) {
    const seen = new Set<number>()
    for (const item of row) {
      if (centers.some((center) => Math.abs(center - item.x) <= 28)) continue
      const bucket = Math.round(item.x / 5) * 5
      if (seen.has(bucket)) continue
      seen.add(bucket)
      const entry = outside.get(bucket) || { x: item.x, count: 0 }
      entry.count += 1
      outside.set(bucket, entry)
    }
  }
  const extra = [...outside.values()]
    .filter((entry) => entry.count >= threshold)
    .map((entry) => entry.x)
    .sort((a, b) => a - b)
    .slice(0, 8)
  return [...centers, ...extra].sort((a, b) => a - b)
}

function rowKey(row: PdfItem[]): string {
  return row.map((item) => item.str.trim().toLocaleLowerCase('tr-TR')).join('|')
}

function isFooterLine(line: string): boolean {
  const text = line.replace(/\s+/g, ' ').trim()
  return /^(sayfa|page)\s*[:\-]?\s*\d+(\s*\/\s*\d+)?$/i.test(text)
    || /^\d+\s*\/\s*\d+$/.test(text)
    || /^[-–—]\s*\d+\s*[-–—]$/.test(text)
}

/** PDF metin parçalarını satır/sütun tablosuna çevirir; testler için dışa açıktır. */
export function pageText(content: { items?: unknown[] }): string {
  const items = (content.items || [])
    .filter(
      (it): it is { str: string; transform: number[] } =>
        typeof it === 'object' && it !== null && 'str' in it &&
        typeof (it as { str?: unknown }).str === 'string' &&
        'transform' in it && Array.isArray((it as { transform?: unknown }).transform)
    )
    .map((it) => ({ str: it.str, x: it.transform[4], y: it.transform[5] }))
    .filter((it) => it.str.trim().length > 0)

  if (!items.length) return ''
  const rows = groupRows(items)
  if (!rows.length) return ''

  let headerIdx = -1
  let bestScore = -1
  rows.forEach((row, i) => {
    const score = scoreHeaderRow(row.map((item) => item.str))
    const value = (score.valid ? score.mapped + 10 : score.mapped) + (row.length > 1 ? 1 : 0)
    if (value > bestScore) {
      bestScore = value
      headerIdx = i
    }
  })
  // Başlık güvenle bulunamadıysa (ör. sayfada başlık satırı yok) yedek satır
  // "başlık" sayılır; o satırla aynı olan veri satırları silinmemeli.
  const hasHeader = bestScore >= 10
  if (headerIdx < 0 || !hasHeader) {
    headerIdx = rows.reduce((best, row, i) => (row.length > rows[best].length ? i : best), 0)
  }

  const centers = buildCenters(rows[headerIdx], rows)
  const headerKey = rowKey(rows[headerIdx])
  const lines: string[] = []
  rows.forEach((row, i) => {
    if (hasHeader && i !== headerIdx && rowKey(row) === headerKey) return
    const cells: PdfItem[][] = centers.map(() => [])
    for (const item of row) {
      let bestIdx = 0
      let bestDist = Number.POSITIVE_INFINITY
      centers.forEach((center, idx) => {
        const distance = Math.abs(item.x - center)
        if (distance < bestDist) { bestDist = distance; bestIdx = idx }
      })
      cells[bestIdx].push(item)
    }
    const build = (pick: (items: PdfItem[], index: number) => string) =>
      cells.map((items, index) => pick(items, index).trim()).join('\t').replace(/\t+$/, '')
    // Aynı hizadaki kayıtlar y ile ayrılamaz; her hücredeki parça sayısına göre bölünür.
    const parts = Math.max(1, ...cells.map((items) => items.filter((it) => DATE_ITEM.test(it.str)).length))
    if (parts > 1) {
      for (let k = 0; k < parts; k++) {
        const line = build((items) => (items[k] ? items[k].str : ''))
        if (!line.trim() || isFooterLine(line)) continue
        if (!DATE_ITEM.test(line) || !LONG_NUMBER.test(line)) continue
        lines.push(line)
      }
      return
    }
    const line = build((items) => items.map((it) => it.str).join(' '))
    if (!line.trim() || isFooterLine(line)) return
    lines.push(line)
  })
  return lines.join('\n')
}

let ocrWorker: { recognize: (img: unknown) => Promise<{ data: { text: string } }>; terminate: () => Promise<unknown> } | null = null

async function getOcrWorker() {
  if (ocrWorker) return ocrWorker
  const { createWorker } = await import('tesseract.js')
  const b = assetBase()
  ocrWorker = (await createWorker('tur+eng', 1, {
    workerPath: `${b}tesseract/worker.min.js`,
    corePath: `${b}tesseract`,
    langPath: `${b}tesseract/lang`
  })) as unknown as typeof ocrWorker
  return ocrWorker!
}

export async function terminateOcr(): Promise<void> {
  if (ocrWorker) {
    await ocrWorker.terminate()
    ocrWorker = null
  }
}

export async function extractPdf(file: File, onProgress?: (p: number) => void): Promise<ExtractResult> {
  const pdfjs = await import('pdfjs-dist')
  const workerUrl = (await import('pdfjs-dist/build/pdf.worker.min.mjs?url')).default
  pdfjs.GlobalWorkerOptions.workerSrc = workerUrl

  const data = new Uint8Array(await file.arrayBuffer())
  const loadingTask = pdfjs.getDocument({ data })
  const pdf = await loadingTask.promise
  let text = ''
  let rawText = ''
  let usedOcr = false
  const pageStats: PageStat[] = []
  try {
    for (let i = 1; i <= pdf.numPages; i++) {
      const page = await pdf.getPage(i)
      const content = await page.getTextContent()
      const extracted = pageText(content as { items?: unknown[] })
      if (extracted.replace(/\s/g, '').length >= 20) {
        text += extracted + '\n'
        rawText += `--- Sayfa ${i} ---\n${extracted}\n`
        pageStats.push(pageStat(i, extracted))
      } else {
        usedOcr = true
        const viewport = page.getViewport({ scale: 2 })
        const canvas = document.createElement('canvas')
        canvas.width = Math.ceil(viewport.width)
        canvas.height = Math.ceil(viewport.height)
        const ctx = canvas.getContext('2d')
        if (!ctx) throw new Error('OCR için canvas oluşturulamadı.')
        await page.render({ canvasContext: ctx, viewport } as never).promise
        const worker = await getOcrWorker()
        const result = await worker.recognize(canvas)
        text += result.data.text + '\n'
        rawText += `--- Sayfa ${i} --- (OCR)\n${result.data.text}\n`
        pageStats.push(pageStat(i, result.data.text))
      }
      onProgress?.(i / pdf.numPages)
    }
  } finally {
    await loadingTask.destroy()
  }
  return { text: text.trim(), rawText: rawText.trim(), pages: pdf.numPages, usedOcr, pageStats }
}

export async function ocrImage(file: File, onProgress?: (p: number) => void): Promise<ExtractResult> {
  const worker = await getOcrWorker()
  const result = await worker.recognize(file)
  onProgress?.(1)
  const text = result.data.text.trim()
  return { text, rawText: text, pages: 1, usedOcr: true, pageStats: [pageStat(1, text)] }
}

export async function pdfToTable(
  file: File,
  delimiter: TextDelimiter = 'auto',
  onProgress?: (p: number) => void
): Promise<ParsedTable> {
  const result = await extractPdf(file, onProgress)
  const table = parseTextTable(result.text, delimiter, file.name)
  return {
    ...table,
    rawText: result.rawText,
    pageStats: result.pageStats,
    textRows: result.pageStats.reduce((sum, page) => sum + page.dataLines, 0)
  }
}
