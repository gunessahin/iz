import type { CommunicationRecord } from '../types'

export interface FileGroup {
  name: string
  records: CommunicationRecord[]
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
