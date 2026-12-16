import type { CommunicationRecord } from '../types'
import { formatMsisdn, operatorOf } from './operator'

export interface FileGroup {
  /** Dosyanın benzersiz kimliği; eski kayıtlarda dosya adına düşer. */
  id: string
  name: string
  records: CommunicationRecord[]
}

export interface GroupHat {
  number: string
  operator: string
  extra: number
}

export function groupHat(group: FileGroup, operator?: string): GroupHat | null {
  const counts = new Map<string, number>()
  for (const record of group.records) {
    if (record.msisdn) counts.set(record.msisdn, (counts.get(record.msisdn) || 0) + 1)
  }
  const [main] = [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
  if (!main) return null
  return { number: formatMsisdn(main[0]), operator: operator || operatorOf(main[0]), extra: counts.size - 1 }
}

/** Dosya bazında seçilen operatörü dosyanın ana hat numarasına eşler. */
export function operatorOverridesByHat(
  groups: FileGroup[],
  operators?: Record<string, string>
): Record<string, string> {
  const map: Record<string, string> = {}
  for (const group of groups) {
    const chosen = operators?.[group.id] || operators?.[group.name]
    if (!chosen) continue
    const counts = new Map<string, number>()
    for (const record of group.records) {
      if (record.msisdn) counts.set(record.msisdn, (counts.get(record.msisdn) || 0) + 1)
    }
    const [main] = [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    if (main) map[main[0]] = chosen
  }
  return map
}

export function groupLine(group: FileGroup, operator?: string): string {
  const hat = groupHat(group, operator)
  if (!hat) return '—'
  const label = `${hat.number} — ${hat.operator}`
  return hat.extra > 0 ? `${label} (+${hat.extra} hat)` : label
}

/** Aynı tarih, süre ve numaralarla birebir tekrar eden satır sayısı. */
export function duplicateRecordCount(records: CommunicationRecord[]): number {
  const seen = new Set<string>()
  let extra = 0
  for (const record of records) {
    const key = [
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
    if (seen.has(key)) extra += 1
    else seen.add(key)
  }
  return extra
}

export interface ReportSection {
  /** Dosya ve hat numarasından oluşan benzersiz bölüm kimliği. */
  id: string
  fileId: string
  fileName: string
  /** Ham hat numarası; kayıt eşleştirmesinde kullanılır. */
  msisdn: string
  /** Görünen hat numarası. */
  number: string
  operator: string
  records: CommunicationRecord[]
}

/** Aynı dosyadaki her hattı ayrı rapor bölümüne ayırır; ana hat önce gelir. */
export function reportSections(
  records: CommunicationRecord[],
  operators?: Record<string, string>
): ReportSection[] {
  return groupBySourceFile(records).flatMap((group) => {
    const byHat = new Map<string, CommunicationRecord[]>()
    for (const record of group.records) {
      const number = record.msisdn || '—'
      const list = byHat.get(number)
      if (list) list.push(record)
      else byHat.set(number, [record])
    }
    const chosen = operators?.[group.id] || operators?.[group.name]
    return [...byHat.entries()]
      .sort((a, b) => b[1].length - a[1].length || a[0].localeCompare(b[0]))
      .map(([number, hatRecords]) => {
        const hasNumber = number !== '—'
        return {
          id: `${group.id}::${number}`,
          fileId: group.id,
          fileName: group.name,
          msisdn: number,
          number: hasNumber ? formatMsisdn(number) : '—',
          operator: hasNumber ? chosen || operatorOf(number) : '—',
          records: hatRecords
        }
      })
  })
}

export interface HatGroup {
  number: string
  records: CommunicationRecord[]
  files: string[]
}

/** Hat numarasına göre gruplar; aynı hat birden çok dosyada gelebilir. */
export function groupByHat(records: CommunicationRecord[]): HatGroup[] {
  const map = new Map<string, { records: CommunicationRecord[]; files: Set<string> }>()
  for (const record of records) {
    const number = record.msisdn || '—'
    const entry = map.get(number)
    if (entry) {
      entry.records.push(record)
      entry.files.add(record.sourceFile || 'Dosya')
    } else {
      map.set(number, { records: [record], files: new Set([record.sourceFile || 'Dosya']) })
    }
  }
  return [...map.entries()]
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([number, entry]) => ({ number, records: entry.records, files: [...entry.files] }))
}

export function groupBySourceFile(records: CommunicationRecord[]): FileGroup[] {
  const groups = new Map<string, { name: string; records: CommunicationRecord[] }>()
  for (const record of records) {
    const name = record.sourceFile || 'Dosya'
    const key = record.evidenceId || name
    const entry = groups.get(key)
    if (entry) entry.records.push(record)
    else groups.set(key, { name, records: [record] })
  }
  return [...groups.entries()].map(([id, entry]) => ({ id, name: entry.name, records: entry.records }))
}
