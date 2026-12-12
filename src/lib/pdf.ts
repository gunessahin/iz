import type { ParsedTable } from '../types'
import { parseTextTable, type TextDelimiter } from './textTable'
import { scoreHeaderRow } from './headers'

export interface ExtractResult {
  text: string
  pages: number
  usedOcr: boolean
}

function assetBase(): string {
  return new URL(import.meta.env.BASE_URL, window.location.href).href
}

interface PdfItem {
  str: string
  x: number
  y: number
}

function groupRows(items: PdfItem[]): PdfItem[][] {
  const sorted = [...items].sort((a, b) => b.y - a.y || a.x - b.x)
  const rows: PdfItem[][] = []
  for (const item of sorted) {
    const row = rows[rows.length - 1]
    const rowY = row ? row.reduce((sum, it) => sum + it.y, 0) / row.length : Number.NaN
    if (row && Math.abs(rowY - item.y) <= 5) row.push(item)
    else rows.push([item])
  }
  return rows.map((row) => row.sort((a, b) => a.x - b.x))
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
  let extra = 0
  for (const row of rows) {
    for (const item of row) {
      if (extra >= 8) break
      if (centers.every((center) => Math.abs(center - item.x) > 28)) {
        centers.push(item.x)
        centers.sort((a, b) => a - b)
        extra++
      }
    }
  }
  return centers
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
  if (headerIdx < 0 || bestScore <= 1) {
    headerIdx = rows.reduce((best, row, i) => (row.length > rows[best].length ? i : best), 0)
  }

  const centers = buildCenters(rows[headerIdx], rows)
  const headerKey = rowKey(rows[headerIdx])
  const lines: string[] = []
  rows.forEach((row, i) => {
    if (i !== headerIdx && rowKey(row) === headerKey) return
    const cells = new Array(centers.length).fill('') as string[]
    for (const item of row) {
      let bestIdx = 0
      let bestDist = Number.POSITIVE_INFINITY
      centers.forEach((center, idx) => {
        const distance = Math.abs(item.x - center)
        if (distance < bestDist) { bestDist = distance; bestIdx = idx }
      })
      cells[bestIdx] = (cells[bestIdx] ? cells[bestIdx] + ' ' : '') + item.str
    }
    const line = cells.map((cell) => cell.trim()).join('\t').replace(/\t+$/, '')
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
  let usedOcr = false
  try {
    for (let i = 1; i <= pdf.numPages; i++) {
      const page = await pdf.getPage(i)
      const content = await page.getTextContent()
      const extracted = pageText(content as { items?: unknown[] })
      if (extracted.replace(/\s/g, '').length >= 20) {
        text += extracted + '\n'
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
      }
      onProgress?.(i / pdf.numPages)
    }
  } finally {
    await loadingTask.destroy()
  }
  return { text: text.trim(), pages: pdf.numPages, usedOcr }
}

export async function ocrImage(file: File, onProgress?: (p: number) => void): Promise<ExtractResult> {
  const worker = await getOcrWorker()
  const result = await worker.recognize(file)
  onProgress?.(1)
  return { text: result.data.text.trim(), pages: 1, usedOcr: true }
}

export async function pdfToTable(
  file: File,
  delimiter: TextDelimiter = 'auto',
  onProgress?: (p: number) => void
): Promise<ParsedTable> {
  const result = await extractPdf(file, onProgress)
  return parseTextTable(result.text, delimiter, file.name)
}
