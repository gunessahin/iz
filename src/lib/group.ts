import type { CommunicationRecord } from '../types'
import { formatMsisdn, operatorOf } from './operator'

export interface FileGroup {
  name: string
  records: CommunicationRecord[]
}

export function groupLine(group: FileGroup, operator?: string): string {
  const counts = new Map<string, number>()
  for (const record of group.records) {
    if (record.msisdn) counts.set(record.msisdn, (counts.get(record.msisdn) || 0) + 1)
  }
  const [main] = [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
  if (!main) return '—'
  const label = `${formatMsisdn(main[0])} · ${operator || operatorOf(main[0])}`
  return counts.size > 1 ? `${label} (+${counts.size - 1} hat)` : label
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
