import type { CaseInfo, CommunicationRecord, EvidenceMeta, ExpertProfile } from '../types'
import { DATE_SHIFT_DAYS, buildPseudonyms } from './anonymize'
import { parseDateTime, sha256Hex } from './util'
import { operatorOf } from './operator'

const REPORT_SALT = 'iz-anonim-rapor-v1'

export interface AnonymizeReportInput {
  profile: ExpertProfile
  caseInfo: CaseInfo
  records: CommunicationRecord[]
  evidence: EvidenceMeta[]
  timezone: 'UTC' | 'UTC+3'
  operators?: Record<string, string>
}

export interface AnonymizedReportInput extends AnonymizeReportInput {
  anonymized: true
}

function shiftIso(value: string, days: number): string {
  const time = Date.parse(value)
  return Number.isNaN(time) ? value : new Date(time - days * 86400000).toISOString()
}

function shiftRaw(value: string, timezone: 'UTC' | 'UTC+3', days: number): string {
  if (!value) return ''
  const iso = parseDateTime(value, '', timezone).iso
  return iso ? shiftIso(iso, days) : value
}

function shiftRange(
  range: EvidenceMeta['declaredRange'],
  timezone: 'UTC' | 'UTC+3',
  days: number
): EvidenceMeta['declaredRange'] {
  if (!range) return undefined
  const start = parseDateTime(range.start, '', timezone).iso
  const end = parseDateTime(range.end, '', timezone).iso
  if (!start || !end) return range
  return { start: shiftIso(start, days), end: shiftIso(end, days), hasTime: range.hasTime }
}

/**
 * Rapor ve ekleri için kişisel alanları gizler: numaralar deterministik takma
 * numaraya, dosya adları Dosya-N'ye döner; tarihler sabit gün kaydırılır.
 */
export async function anonymizeReportInput(input: AnonymizeReportInput): Promise<AnonymizedReportInput> {
  const days = DATE_SHIFT_DAYS
  const numbers = await buildPseudonyms(input.records.flatMap((record) => [record.msisdn, record.counterpart]))
  const anonNumber = (value: string): string => numbers.get(value) || ''

  const numberCounts = new Map<string, Map<string, number>>()
  for (const record of input.records) {
    const key = record.evidenceId ? `evidence:${record.evidenceId}` : `file:${record.sourceFile || 'Dosya'}`
    const counts = numberCounts.get(key) || new Map<string, number>()
    if (record.msisdn) counts.set(record.msisdn, (counts.get(record.msisdn) || 0) + 1)
    numberCounts.set(key, counts)
  }
  const operatorOfSource = (key: string): string => {
    const counts = numberCounts.get(key)
    if (!counts) return ''
    const [main] = [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    return main ? operatorOf(main[0]) : ''
  }

  const nameById = new Map<string, string>()
  const idById = new Map<string, string>()
  const nameByName = new Map<string, string>()
  input.evidence.forEach((item, index) => {
    const name = `Dosya-${index + 1}`
    nameById.set(item.id, name)
    idById.set(item.id, `anon-e${index + 1}`)
    nameByName.set(item.name, name)
  })

  const fileNames = new Map<string, string>()
  const fileName = (record: CommunicationRecord): string => {
    if (record.evidenceId && nameById.has(record.evidenceId)) return nameById.get(record.evidenceId)!
    if (record.sourceFile && nameByName.has(record.sourceFile)) return nameByName.get(record.sourceFile)!
    const key = record.sourceFile || 'Dosya'
    const known = fileNames.get(key)
    if (known) return known
    const value = `Dosya-${nameById.size + fileNames.size + 1}`
    fileNames.set(key, value)
    return value
  }

  const records = input.records.map((record, index) => ({
    ...record,
    id: `anon-${index + 1}`,
    msisdn: anonNumber(record.msisdn),
    counterpart: anonNumber(record.counterpart),
    start: shiftIso(record.start, days),
    cellId: '',
    lac: '',
    mcc: '',
    mnc: '',
    imei: '',
    imsi: '',
    ip: '',
    port: '',
    roaming: false,
    sourceFile: fileName(record),
    evidenceId: record.evidenceId ? idById.get(record.evidenceId) : undefined
  }))

  const hashes = await Promise.all(
    input.evidence.map((item) => (item.sha256 ? sha256Hex(`${REPORT_SALT}:${item.sha256}`) : Promise.resolve('')))
  )
  const evidence = input.evidence.map((item, index) => ({
    ...item,
    id: `anon-e${index + 1}`,
    name: `Dosya-${index + 1}`,
    sha256: hashes[index],
    declaredRange: shiftRange(item.declaredRange, input.timezone, days),
    skippedRows: item.skippedRows?.map((row) => ({ row: row.row, reason: row.reason, preview: 'Gizlendi' })),
    pageStats: undefined,
    rawText: undefined
  }))

  const operators: Record<string, string> = {}
  input.evidence.forEach((item, index) => {
    const chosen = input.operators?.[item.id] || input.operators?.[item.name] || operatorOfSource(`evidence:${item.id}`)
    if (!chosen) return
    operators[`anon-e${index + 1}`] = chosen
    operators[`Dosya-${index + 1}`] = chosen
  })
  for (const [source, name] of fileNames) {
    const chosen = input.operators?.[source] || operatorOfSource(`file:${source}`)
    if (chosen) operators[name] = chosen
  }

  const caseInfo: CaseInfo = {
    court: 'ÖRNEK MAHKEME',
    fileNo: 'ORNEK-DOSYA',
    plaintiff: 'DAVACI',
    plaintiffRep: 'DAVACI VEKİLİ',
    defendant: 'DAVALI',
    defendantRep: 'DAVALI VEKİLİ',
    caseDate: shiftRaw(input.caseInfo.caseDate, input.timezone, days),
    caseSubject: 'Örnek dava konusu.',
    assignmentDate: shiftRaw(input.caseInfo.assignmentDate, input.timezone, days),
    deadline: input.caseInfo.deadline,
    reportDate: shiftRaw(input.caseInfo.reportDate, input.timezone, days),
    assignmentSubject: 'Örnek görevlendirme konusu.',
    material: 'Örnek inceleme materyali.'
  }

  return {
    profile: { fullName: 'ÖRNEK BİLİRKİŞİ', sicilNo: 'ORNEK', title: '', field: '', institution: '' },
    caseInfo,
    records,
    evidence,
    timezone: input.timezone,
    operators,
    anonymized: true
  }
}
