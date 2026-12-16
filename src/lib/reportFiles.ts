import type { CaseInfo, CommunicationRecord, EvidenceMeta, ExpertProfile } from '../types'
import type { ReportCriteria } from './criteria'
import { reportSections } from './group'
import { dedupeRecords, duplicateGroups } from './importCheck'
import { dedupeActive } from './criteria'
import { buildHeatmap } from './heatmap'
import { heatmapPng } from './heatmapImage'
import { downloadBlob } from './util'

export interface ReportInput {
  profile: ExpertProfile
  caseInfo: CaseInfo
  records: CommunicationRecord[]
  evidence: EvidenceMeta[]
  timezone: 'UTC' | 'UTC+3'
  criteria: ReportCriteria
  operators?: Record<string, string>
}

function fileName(prefix: string, fileNo: string): string {
  return `${prefix}-${(fileNo || 'rapor').replace(/[^\w.-]+/g, '_')}.docx`
}

export async function downloadSimpleReport(input: ReportInput): Promise<void> {
  const tz = input.timezone === 'UTC+3' ? 'Europe/Istanbul' : 'UTC'
  const analysis = dedupeActive(input.criteria) ? dedupeRecords(input.records) : input.records
  const heatmapImages: Array<Uint8Array | undefined> = []
  for (const section of reportSections(analysis, input.operators)) {
    const heatmap = buildHeatmap(section.records, tz)
    heatmapImages.push(heatmap.total > 0 ? await heatmapPng(heatmap) : undefined)
  }
  const { generateSimpleReportDocx } = await import('./simpleReport')
  const blob = await generateSimpleReportDocx({ ...input, heatmapImages })
  downloadBlob(blob, fileName('Bilirkisi-Raporu', input.caseInfo.fileNo))
}

export async function downloadDetailReport(
  input: Omit<ReportInput, 'evidence'> & { evidence?: EvidenceMeta[] }
): Promise<void> {
  const { generateDetailReportDocx } = await import('./detailReport')
  const blob = await generateDetailReportDocx(input)
  downloadBlob(blob, fileName('Ayrintili-Gorusme-Listesi', input.caseInfo.fileNo))
}

export async function downloadDuplicateList(
  input: Pick<ReportInput, 'profile' | 'caseInfo' | 'records' | 'evidence' | 'timezone' | 'operators'>
): Promise<void> {
  const { generateDuplicateListDocx } = await import('./duplicateList')
  const blob = await generateDuplicateListDocx(input)
  downloadBlob(blob, fileName('Mukerrer-Kayit-Listesi', input.caseInfo.fileNo))
}

export async function downloadCoverLetter(
  input: Pick<ReportInput, 'profile' | 'caseInfo' | 'records'>
): Promise<void> {
  const { generateCoverLetterDocx } = await import('./coverLetter')
  const blob = await generateCoverLetterDocx({
    profile: input.profile,
    caseInfo: input.caseInfo,
    hasDuplicates: duplicateGroups(input.records).length > 0
  })
  downloadBlob(blob, fileName('Ustyazi', input.caseInfo.fileNo))
}
