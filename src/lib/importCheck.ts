import * as XLSX from 'xlsx'
import type { CommunicationRecord, EvidenceMeta } from '../types'
import { fmtDateTime } from './util'

/** Raporun ana metninde gösterilen mükerrer grup sayısı; tamamı ayrıntılı görüşme listesindedir. */
export const DUPLICATE_PREVIEW = 10

export interface DuplicateGroup {
  count: number
  records: CommunicationRecord[]
}

/** Dosya içinde birebir aynı satırları bulmak için anahtar (dosya adı dahil). */
function recordKey(record: CommunicationRecord): string {
  return [
    record.sourceFile || '',
    record.msisdn,
    record.counterpart,
    record.direction,
    record.type,
    record.start,
    record.durationSec,
    record.cellId,
    record.lac,
    record.imei,
    record.imsi
  ].join('|')
}

/** Aynı dosyada, aynı tarih, süre ve numaralarla tekrar eden kayıt grupları (en çok tekrar eden başta). */
export function duplicateGroups(records: CommunicationRecord[]): DuplicateGroup[] {
  const map = new Map<string, CommunicationRecord[]>()
  for (const record of records) {
    const key = recordKey(record)
    const list = map.get(key)
    if (list) list.push(record)
    else map.set(key, [record])
  }
  return [...map.values()]
    .filter((list) => list.length > 1)
    .map((list) => ({ count: list.length, records: list }))
    .sort((a, b) => b.count - a.count || a.records[0].start.localeCompare(b.records[0].start))
}

/** Aynı dosyadaki birebir aynı satırların ilkini bırakır; diğer dosyalara dokunmaz. */
export function dedupeRecords(records: CommunicationRecord[]): CommunicationRecord[] {
  const seen = new Set<string>()
  const out: CommunicationRecord[] = []
  for (const record of records) {
    const key = recordKey(record)
    if (seen.has(key)) continue
    seen.add(key)
    out.push(record)
  }
  return out
}

const DIRECTION_TEXT: Record<string, string> = {
  MO: 'Giden',
  'SMS-MO': 'Giden',
  MT: 'Gelen',
  'SMS-MT': 'Gelen',
  DATA: 'Veri'
}

const TYPE_TEXT: Record<string, string> = {
  VOICE: 'Sesli',
  SMS: 'SMS',
  DATA: 'Veri',
  OTHER: 'Diğer'
}

/** Eksik ve tekrar eden satırları incelemek için üç sayfalık kontrol dosyası. */
export function checkWorkbook(
  records: CommunicationRecord[],
  evidence: EvidenceMeta[],
  opts: { timeZone: string }
): Blob {
  const groups = duplicateGroups(records)

  const summary = evidence.map((item) => {
    const own = records.filter((record) => record.sourceFile === item.name)
    return [
      item.name,
      item.declaredCount ? String(item.declaredCount) : '—',
      item.parsedRows ? String(item.parsedRows) : '—',
      String(own.length),
      String(item.skippedRows?.length || 0),
      item.declaredCount && item.declaredCount > own.length ? String(item.declaredCount - own.length) : '0'
    ]
  })

  const duplicates: string[][] = []
  groups.forEach((group, index) => {
    for (const record of group.records) {
      duplicates.push([
        `Tekrar ${index + 1}`,
        String(group.count),
        record.sourceFile || '',
        fmtDateTime(record.start, opts.timeZone),
        DIRECTION_TEXT[record.direction] || '',
        TYPE_TEXT[record.type] || '',
        record.msisdn,
        record.counterpart,
        String(record.durationSec || 0)
      ])
    }
  })

  const skipped: string[][] = []
  for (const item of evidence) {
    for (const row of item.skippedRows || []) {
      skipped.push([item.name, String(row.row), row.reason, row.preview])
    }
  }

  const book = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(
    book,
    XLSX.utils.aoa_to_sheet([
      ['Dosya', 'Bildirilen kayıt', 'Tabloda bulunan', 'Okunan kayıt', 'Atlanan satır', 'Eksik'],
      ...summary
    ]),
    'Ozet'
  )
  XLSX.utils.book_append_sheet(
    book,
    XLSX.utils.aoa_to_sheet([
      ['Grup', 'Grup adedi', 'Dosya', 'Tarih/Saat', 'Yön', 'Tür', 'Arayan', 'Aranan', 'Süre (sn)'],
      ...duplicates
    ]),
    'Tekrarlar'
  )
  XLSX.utils.book_append_sheet(
    book,
    XLSX.utils.aoa_to_sheet([['Dosya', 'Satır', 'Neden', 'Satır içeriği'], ...skipped]),
    'Atlanan'
  )
  const data = XLSX.write(book, { bookType: 'xlsx', type: 'array' }) as ArrayBuffer
  return new Blob([data], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' })
}
