import type { CommunicationRecord, EvidenceMeta } from '../types'
import { DIRECTION_LABELS, typeLabel } from './labels'
import { formatMsisdn } from './operator'
import { fmtDateTime, fmtNumber } from './util'

/** Raporun ana metninde gösterilen mükerrer grup sayısı; tamamı ayrıntılı görüşme listesindedir. */
export const DUPLICATE_PREVIEW = 10

export interface DuplicateGroup {
  count: number
  records: CommunicationRecord[]
}

/** Dosya içinde birebir aynı satırları bulmak için anahtar (dosya adı dahil). */
function recordKey(record: CommunicationRecord): string {
  return [
    record.evidenceId || record.sourceFile || '',
    record.msisdn,
    record.counterpart,
    record.direction,
    record.type,
    record.start,
    record.durationSec,
    record.cellId,
    record.lac,
    record.mcc,
    record.mnc,
    record.imei,
    record.imsi,
    record.ip,
    record.port,
    record.roaming,
    record.tipCode
  ].join('|')
}

/** Aynı SHA-256 özetini taşıyan dosya adları; aynı içerik iki kez yüklenmiş olabilir. */
export function identicalEvidenceGroups(evidence: EvidenceMeta[]): string[][] {
  const byHash = new Map<string, string[]>()
  for (const item of evidence) {
    if (!item.sha256) continue
    const names = byHash.get(item.sha256)
    if (names) names.push(item.name)
    else byHash.set(item.sha256, [item.name])
  }
  return [...byHash.values()].filter((names) => names.length > 1)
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

export interface ControlHat {
  /** Ham hat numarası; eşleştirme için kullanılır. */
  msisdn: string
  /** Mükerrer satırlar: sıra, dosya, grup, adet, dosya satırı, tarih/saat, yön, tür, karşı numara, süre. */
  rows: string[][]
  /** Mükerrer satırların geldiği benzersiz dosya adları. */
  files: string[]
  /** Aynı adlı farklı dosyaları da ayıran benzersiz dosya sayısı. */
  fileCount: number
  groups: number
  sms: number
  voice: number
  data: number
  other: number
}

export interface ControlRows {
  summary: string[][]
  hats: ControlHat[]
  skipped: string[][]
}

/** Mükerrer kayıt listesi: dosya özeti, hat bazında tekrar eden satırlar ve okunamayan satırlar. */
export function controlRows(
  records: CommunicationRecord[],
  evidence: EvidenceMeta[],
  opts: { timeZone: string }
): ControlRows {
  const summary = evidence.map((item) => {
    const own = records.filter(
      (record) => record.evidenceId === item.id || (!record.evidenceId && record.sourceFile === item.name)
    )
    const repeated = duplicateGroups(own).reduce((sum, group) => sum + group.count - 1, 0)
    return [
      item.name,
      item.declaredCount === undefined ? 'Yazmıyor' : fmtNumber(item.declaredCount),
      fmtNumber(own.length),
      fmtNumber(own.length - repeated),
      fmtNumber(repeated),
      fmtNumber(item.skippedRows?.length || 0)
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
            String(rows.length + 1),
            record.sourceFile || '—',
            `Grup ${index + 1}`,
            String(group.count),
            record.sourceRow > 0 ? String(record.sourceRow) : '—',
            fmtDateTime(record.start, opts.timeZone),
            DIRECTION_LABELS[record.direction] || 'Bilinmiyor',
            typeLabel(record.type),
            formatMsisdn(record.counterpart) || record.counterpart || '—',
            String(record.durationSec || 0)
          ])
        }
      })
      const flat = groups.flatMap((group) => group.records)
      const sms = flat.filter((record) => record.type === 'SMS').length
      const voice = flat.filter((record) => record.type === 'VOICE').length
      const data = flat.filter((record) => record.type === 'DATA').length
      const other = flat.length - sms - voice - data
      const files = [...new Set(flat.map((record) => record.sourceFile || '—'))]
      const fileCount = new Set(flat.map((record) => record.evidenceId || record.sourceFile || '—')).size
      return { msisdn, rows, files, fileCount, groups: groups.length, sms, voice, data, other }
    })

  const skipped: string[][] = []
  for (const item of evidence) {
    for (const row of item.skippedRows || []) {
      skipped.push([String(skipped.length + 1), item.name, String(row.row), row.reason, row.preview])
    }
  }

  return { summary, hats, skipped }
}
