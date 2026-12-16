import JSZip from 'jszip'
import { describe, expect, it, vi } from 'vitest'
import type { CaseInfo, CommunicationRecord, EvidenceMeta, ExpertProfile } from '../types'
import { DEFAULT_CRITERIA } from './criteria'
import { buildAnonymizedReportBundle } from './reportFiles'

vi.mock('./heatmapImage', () => ({
  heatmapPng: async () =>
    Uint8Array.from(
      atob(
        'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='
      ),
      (char) => char.charCodeAt(0)
    )
}))

function rec(part: Partial<CommunicationRecord> & { start: string }): CommunicationRecord {
  return {
    id: part.start + (part.counterpart || ''),
    msisdn: '05393836389',
    counterpart: '05321111111',
    direction: 'MO',
    type: 'VOICE',
    durationSec: 60,
    cellId: 'C001',
    lac: '1001',
    mcc: '286',
    mnc: '01',
    imei: '350000000000001',
    imsi: '286010000000001',
    ip: '10.0.0.1',
    port: '1234',
    roaming: false,
    sourceRow: 2,
    sourceFile: 'gercek-dosya.xlsx',
    evidenceId: 'e1',
    ...part
  }
}

const profile: ExpertProfile = {
  fullName: 'Gerçek Bilirkişi',
  sicilNo: '1234',
  title: 'Bilgisayar Mühendisi',
  field: '',
  institution: 'Gerçek Kurum'
}

const caseInfo: CaseInfo = {
  court: 'Ankara 5. Asliye Hukuk Mahkemesi',
  fileNo: '2026/123',
  plaintiff: 'Gerçek Davacı',
  plaintiffRep: '',
  defendant: 'Gerçek Davalı',
  defendantRep: '',
  caseDate: '2026-02-03',
  caseSubject: 'Gerçek dava konusu',
  assignmentDate: '2026-03-04',
  deadline: '30 gün',
  reportDate: '2026-04-05',
  assignmentSubject: 'Gerçek görevlendirme konusu',
  material: 'Gerçek inceleme materyali'
}

const evidence: EvidenceMeta[] = [
  {
    id: 'e1',
    name: 'gercek-dosya.xlsx',
    size: 1024,
    sha256: 'abc123',
    importedAt: '2026-12-12T09:00:00.000Z',
    kind: 'xlsx'
  }
]

const records = [
  rec({ id: 'a1', start: '2026-12-01T09:00:00.000Z' }),
  rec({ id: 'a2', start: '2026-12-01T09:00:00.000Z' })
]

function readBlob(blob: Blob): Promise<ArrayBuffer> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result as ArrayBuffer)
    reader.onerror = () => reject(reader.error)
    reader.readAsArrayBuffer(blob)
  })
}

async function docTexts(blob: Blob): Promise<Record<string, string>> {
  const zip = await JSZip.loadAsync(await readBlob(blob))
  const result: Record<string, string> = {}
  for (const name of Object.keys(zip.files)) {
    if (!name.endsWith('.docx')) continue
    const inner = await JSZip.loadAsync(await zip.file(name)!.async('arraybuffer'))
    const xml = (await inner.file('word/document.xml')?.async('string')) || ''
    result[name] = xml.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ')
  }
  return result
}

describe('buildAnonymizedReportBundle', () => {
  it('rapor ve iki eki tek ZIP içinde anonim olarak üretir', async () => {
    const blob = await buildAnonymizedReportBundle({
      profile,
      caseInfo,
      records,
      evidence,
      timezone: 'UTC+3',
      criteria: DEFAULT_CRITERIA,
      operators: { e1: 'Turkcell' }
    })
    const texts = await docTexts(blob)

    expect(Object.keys(texts).sort()).toEqual([
      'Anonim-Ayrintili-Gorusme-Listesi.docx',
      'Anonim-Bilirkisi-Raporu.docx',
      'Anonim-Mukerrer-Kayit-Listesi.docx'
    ])
    const all = Object.values(texts).join(' ')
    for (const value of [
      'Gerçek Bilirkişi',
      'Gerçek Davacı',
      'Gerçek Davalı',
      'Ankara 5. Asliye Hukuk Mahkemesi',
      '2026/123',
      '05393836389',
      '05321111111',
      'gercek-dosya',
      'abc123'
    ]) {
      expect(all).not.toContain(value)
    }
    expect(texts['Anonim-Bilirkisi-Raporu.docx']).toContain('ÖRNEK BİLİRKİŞİ')
    expect(texts['Anonim-Bilirkisi-Raporu.docx']).toContain('Bu anonim örnekte dosya adları')
    expect(texts['Anonim-Bilirkisi-Raporu.docx']).toContain('Dosya-1')
    expect(texts['Anonim-Mukerrer-Kayit-Listesi.docx']).toContain('EK-2')
  }, 30000)
})
