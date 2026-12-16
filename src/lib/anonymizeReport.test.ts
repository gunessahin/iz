import JSZip from 'jszip'
import { describe, expect, it } from 'vitest'
import type { CaseInfo, CommunicationRecord, EvidenceMeta, ExpertProfile } from '../types'
import { anonymizeReportInput } from './anonymizeReport'
import { DEFAULT_CRITERIA } from './criteria'
import { generateSimpleReportDocx } from './simpleReport'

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
  field: 'Bilişim',
  institution: 'Gerçek Kurum'
}

const caseInfo: CaseInfo = {
  court: 'Ankara 5. Asliye Hukuk Mahkemesi',
  fileNo: '2026/123',
  plaintiff: 'Gerçek Davacı',
  plaintiffRep: 'Av. Gerçek Vekil',
  defendant: 'Gerçek Davalı',
  defendantRep: 'Av. Gerçek Vekil 2',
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
    kind: 'xlsx',
    declaredCount: 2,
    parsedRows: 2,
    declaredRange: { start: '17/09/2023', end: '17/09/2025', hasTime: false },
    skippedRows: [{ row: 5, reason: 'Tarih çözümlenemedi.', preview: '14 · 5393836389' }],
    pageStats: [{ page: 1, lines: 3, withDate: 2, withTime: 2, dataLines: 2, doubleLines: 0, first: '01.12.2026 12:00:00', last: '01.12.2026 13:00:00' }],
    rawText: 'gerçek ham metin 05393836389',
    usedOcr: true
  }
]

const records = [
  rec({ id: 'a', start: '2026-12-01T09:00:00.000Z' }),
  rec({ id: 'b', start: '2026-12-01T10:00:00.000Z', counterpart: '05393836389', direction: 'MT' })
]

function readBlob(blob: Blob): Promise<ArrayBuffer> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result as ArrayBuffer)
    reader.onerror = () => reject(reader.error)
    reader.readAsArrayBuffer(blob)
  })
}

async function docText(blob: Blob): Promise<string> {
  const zip = await JSZip.loadAsync(await readBlob(blob))
  const xml = (await zip.file('word/document.xml')?.async('string')) || ''
  return xml.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ')
}

describe('anonymizeReportInput', () => {
  it('numaraları, adları, dosya adlarını ve tarihleri gizler', async () => {
    const anon = await anonymizeReportInput({
      profile,
      caseInfo,
      records,
      evidence,
      timezone: 'UTC+3',
      operators: { e1: 'Turkcell' }
    })

    expect(anon.records.map((record) => record.msisdn)).not.toContain('05393836389')
    expect(anon.records.map((record) => record.counterpart)).not.toContain('05321111111')
    expect(anon.records[0].msisdn).toBe(anon.records[1].counterpart)
    expect(anon.records[0].sourceFile).toBe('Dosya-1')
    expect(anon.records[0].evidenceId).toBe('anon-e1')
    expect(anon.records[0].cellId).toBe('')
    expect(anon.records[0].imei).toBe('')
    expect(anon.records[0].start).not.toBe(records[0].start)

    expect(anon.caseInfo.court).toBe('ÖRNEK MAHKEME')
    expect(anon.caseInfo.fileNo).toBe('ORNEK-DOSYA')
    expect(anon.caseInfo.plaintiff).toBe('DAVACI')
    expect(anon.caseInfo.caseSubject).toBe('Örnek dava konusu.')
    expect(anon.profile.fullName).toBe('ÖRNEK BİLİRKİŞİ')
    expect(anon.profile.institution).toBe('')

    expect(anon.evidence[0].name).toBe('Dosya-1')
    expect(anon.evidence[0].sha256).not.toBe('abc123')
    expect(anon.evidence[0].sha256).toMatch(/^[a-f0-9]{64}$/)
    expect(anon.evidence[0].declaredRange?.start).not.toBe('17/09/2023')
    expect(anon.evidence[0].skippedRows?.[0].preview).toBe('Gizlendi')
    expect(anon.evidence[0].rawText).toBeUndefined()
    expect(anon.evidence[0].pageStats).toBeUndefined()
    expect(anon.operators).toEqual({ 'anon-e1': 'Turkcell', 'Dosya-1': 'Turkcell' })
    expect(anon.anonymized).toBe(true)
  })

  it('anonim girdiden üretilen raporda gerçek kişisel bilgi kalmaz', async () => {
    const anon = await anonymizeReportInput({
      profile,
      caseInfo,
      records,
      evidence,
      timezone: 'UTC+3',
      operators: { e1: 'Turkcell' }
    })
    const text = await docText(await generateSimpleReportDocx({ ...anon, criteria: DEFAULT_CRITERIA }))

    for (const value of [
      'Gerçek Bilirkişi',
      'Gerçek Davacı',
      'Gerçek Davalı',
      'Ankara 5. Asliye Hukuk Mahkemesi',
      '2026/123',
      '05393836389',
      '05321111111',
      'gercek-dosya',
      'abc123',
      '350000000000001',
      '10.0.0.1'
    ]) {
      expect(text).not.toContain(value)
    }
    expect(text).toContain('ÖRNEK BİLİRKİŞİ')
    expect(text).toContain('Dosya-1')
    expect(text).toContain('Bu anonim örnekte dosya adları')
  })
})
