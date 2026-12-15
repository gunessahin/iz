import type { CommunicationRecord, EvidenceMeta } from '../types'
import { formatMsisdn } from './operator'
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

export interface ControlHat {
  /** Ham hat numarası; eşleştirme için kullanılır. */
  msisdn: string
  /** Mükerrer satırlar: grup, adet, dosya satırı, tarih/saat, yön, tür, aranan, süre. */
  rows: string[][]
  groups: number
  sms: number
  voice: number
}

export interface ControlRows {
  summary: string[][]
  hats: ControlHat[]
  skipped: string[][]
}

/** Mükerrer kayıt listesi: dosya özeti, hat bazında mükerrer satırlar ve atlanan satırlar. */
export function controlRows(
  records: CommunicationRecord[],
  evidence: EvidenceMeta[],
  opts: { timeZone: string }
): ControlRows {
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

  const byHat = new Map<string, DuplicateGroup[]>()
  for (const group of duplicateGroups(records)) {
    const msisdn = group.records[0]?.msisdn || '—'
    const list = byHat.get(msisdn)
    if (list) list.push(group)
    else byHat.set(msisdn, [group])
  }

  const hats = [...byHat.entries()]
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([msisdn, groups]) => {
      const rows: string[][] = []
      groups.forEach((group, index) => {
        for (const record of group.records) {
          rows.push([
            `Tekrar ${index + 1}`,
            String(group.count),
            record.sourceRow > 0 ? String(record.sourceRow) : '—',
            fmtDateTime(record.start, opts.timeZone),
            DIRECTION_TEXT[record.direction] || '',
            TYPE_TEXT[record.type] || '',
            formatMsisdn(record.counterpart) || record.counterpart,
            String(record.durationSec || 0)
          ])
        }
      })
      const flat = groups.flatMap((group) => group.records)
      const sms = flat.filter((record) => record.type === 'SMS').length
      return { msisdn, rows, groups: groups.length, sms, voice: flat.length - sms }
    })

  const skipped: string[][] = []
  for (const item of evidence) {
    for (const row of item.skippedRows || []) {
      skipped.push([item.name, String(row.row), row.reason, row.preview])
    }
  }

  return { summary, hats, skipped }
}
