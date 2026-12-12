import type { CommunicationRecord } from '../types'
import { formatMsisdn, operatorOf } from './operator'

export interface FileGroup {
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

export function groupLine(group: FileGroup, operator?: string): string {
  const hat = groupHat(group, operator)
  if (!hat) return '—'
  const label = `${hat.number} · ${hat.operator}`
  return hat.extra > 0 ? `${label} (+${hat.extra} hat)` : label
}

export function groupBySourceFile(records: CommunicationRecord[]): FileGroup[] {
  const groups = new Map<string, CommunicationRecord[]>()
  for (const record of records) {
    const name = record.sourceFile || 'Dosya'
    const list = groups.get(name)
    if (list) list.push(record)
    else groups.set(name, [record])
  }
  return [...groups.entries()].map(([name, list]) => ({ name, records: list }))
}
