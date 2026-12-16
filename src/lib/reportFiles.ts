import type { CaseInfo, CommunicationRecord, EvidenceMeta, ExpertProfile } from '../types'
import type { ReportCriteria } from './criteria'
import { reportSections } from './group'
import { dedupeRecords, duplicateGroups } from './importCheck'
import { dedupeActive } from './criteria'
import { buildHeatmap } from './heatmap'
import { heatmapPng } from './heatmapImage'
import { downloadBlob } from './util'
import { anonymizeReportInput } from './anonymizeReport'

export interface ReportInput {
  profile: ExpertProfile
  caseInfo: CaseInfo
  records: CommunicationRecord[]
  evidence: EvidenceMeta[]
  timezone: 'UTC' | 'UTC+3'
  criteria: ReportCriteria
  operators?: Record<string, string>
  anonymized?: boolean
}

function fileName(prefix: string, fileNo: string): string {
  return `${prefix}-${(fileNo || 'rapor').replace(/[^\w.-]+/g, '_')}.docx`
}

export async function buildSimpleReport(input: ReportInput): Promise<Blob> {
  const tz = input.timezone === 'UTC+3' ? 'Europe/Istanbul' : 'UTC'
  const analysis = dedupeActive(input.criteria) ? dedupeRecords(input.records) : input.records
  const heatmapImages: Array<Uint8Array | undefined> = []
  for (const section of reportSections(analysis, input.operators)) {
    const heatmap = buildHeatmap(section.records, tz)
    heatmapImages.push(heatmap.total > 0 ? await heatmapPng(heatmap) : undefined)
  }
  const { generateSimpleReportDocx } = await import('./simpleReport')
  return generateSimpleReportDocx({ ...input, heatmapImages })
}

export async function downloadSimpleReport(input: ReportInput): Promise<void> {
  const blob = await buildSimpleReport(input)
  downloadBlob(blob, fileName('Bilirkisi-Raporu', input.caseInfo.fileNo))
}

export async function buildDetailReport(
  input: Omit<ReportInput, 'evidence'> & { evidence?: EvidenceMeta[] }
): Promise<Blob> {
  const { generateDetailReportDocx } = await import('./detailReport')
  return generateDetailReportDocx(input)
}

export async function downloadDetailReport(
  input: Omit<ReportInput, 'evidence'> & { evidence?: EvidenceMeta[] }
): Promise<void> {
  const blob = await buildDetailReport(input)
  downloadBlob(blob, fileName('Ayrintili-Gorusme-Listesi', input.caseInfo.fileNo))
}

export async function buildDuplicateList(
  input: Pick<ReportInput, 'profile' | 'caseInfo' | 'records' | 'evidence' | 'timezone' | 'operators' | 'anonymized'>
): Promise<Blob> {
  const { generateDuplicateListDocx } = await import('./duplicateList')
  return generateDuplicateListDocx(input)
}

export async function downloadDuplicateList(
  input: Pick<ReportInput, 'profile' | 'caseInfo' | 'records' | 'evidence' | 'timezone' | 'operators' | 'anonymized'>
): Promise<void> {
  const blob = await buildDuplicateList(input)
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

export async function buildAnonymizedReportBundle(input: ReportInput): Promise<Blob> {
  const anonymized = await anonymizeReportInput(input)
  const [report, detail, duplicate] = await Promise.all([
    buildSimpleReport({ ...anonymized, criteria: input.criteria }),
    buildDetailReport({ ...anonymized, criteria: input.criteria }),
    buildDuplicateList(anonymized)
  ])
  const JSZip = (await import('jszip')).default
  const zip = new JSZip()
  zip.file('Anonim-Bilirkisi-Raporu.docx', report)
  zip.file('Anonim-Ayrintili-Gorusme-Listesi.docx', detail)
  zip.file('Anonim-Mukerrer-Kayit-Listesi.docx', duplicate)
  return zip.generateAsync({ type: 'blob' })
}

export async function downloadAnonymizedReportBundle(input: ReportInput): Promise<void> {
  const blob = await buildAnonymizedReportBundle(input)
  downloadBlob(blob, `Anonim-Rapor-${new Date().toISOString().slice(0, 10)}.zip`)
}
