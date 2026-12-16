import JSZip from 'jszip'
import { describe, expect, it } from 'vitest'
import type { CommunicationRecord, EvidenceMeta } from '../types'
import { generateDuplicateListDocx } from './duplicateList'
import { COMPACT_ROW_HEIGHT } from './detailReport'

function rec(part: Partial<CommunicationRecord> & { start: string }): CommunicationRecord {
  return {
    id: part.start + (part.counterpart || ''),
    msisdn: '05000000001',
    counterpart: '05551112233',
    direction: 'MO',
    type: 'VOICE',
    durationSec: 60,
    cellId: '',
    lac: '',
    mcc: '286',
    mnc: '01',
    imei: '',
    imsi: '',
    ip: '',
    port: '',
    roaming: false,
    sourceRow: 2,
    sourceFile: 'hat.xlsx',
    ...part
  }
}

const evidence: EvidenceMeta[] = [
  {
    id: 'e1',
    name: 'hat.xlsx',
    kind: 'xlsx',
    size: 1024,
    sha256: 'abc',
    importedAt: '2026-12-12T09:00:00.000Z',
    declaredCount: 5,
    parsedRows: 4,
    skippedRows: [{ row: 7, reason: 'Tarih çözümlenemedi.', preview: '14 · 5393836389' }]
  }
]

const input = {
  profile: { fullName: 'Örnek Bilirkişi', sicilNo: '1234', title: 'Bilgisayar Mühendisi', field: '', institution: '' },
  caseInfo: {
    court: 'Ankara 5. Asliye Hukuk Mahkemesi',
    fileNo: '2026/123',
    plaintiff: '',
    plaintiffRep: '',
    defendant: '',
    defendantRep: '',
    caseDate: '',
    caseSubject: '',
    assignmentDate: '',
    deadline: '',
    reportDate: '2026-12-12',
    assignmentSubject: '',
    material: ''
  },
  timezone: 'UTC+3' as const
}

function readBlob(blob: Blob): Promise<ArrayBuffer> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result as ArrayBuffer)
    reader.onerror = () => reject(reader.error)
    reader.readAsArrayBuffer(blob)
  })
}

async function docXml(blob: Blob): Promise<string> {
  const zip = await JSZip.loadAsync(await readBlob(blob))
  return (await zip.file('word/document.xml')?.async('string')) || ''
}

async function docText(blob: Blob): Promise<string> {
  return (await docXml(blob))
    .replace(/<[^>]+>/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&apos;/g, "'")
    .replace(/\s+/g, ' ')
}

async function docCore(blob: Blob): Promise<string> {
  const zip = await JSZip.loadAsync(await readBlob(blob))
  return (await zip.file('docProps/core.xml')?.async('string')) || ''
}

describe('generateDuplicateListDocx', () => {
  const records = [
    rec({ id: 'a', start: '2026-12-01T09:00:00.000Z' }),
    rec({ id: 'b', start: '2026-12-01T09:00:00.000Z' }),
    rec({ id: 'c', start: '2026-12-01T11:00:00.000Z', counterpart: '05551112244' })
  ]

  it('künye, dosya özeti, mükerrer ve atlanan satır bölümlerini yazar', async () => {
    const text = await docText(await generateDuplicateListDocx({ ...input, records, evidence }))

    expect(text).toContain('EK-2 — BİLİRKİŞİ RAPORUNA İLİŞKİN MÜKERRER KAYITLAR LİSTESİ')
    expect(text).toContain('2026/123')
    expect(text).toContain('BİLİRKİŞİ: Örnek Bilirkişi — RAPOR TARİHİ: 12.12.2026')
    expect(text.trimEnd().endsWith('12.12.2026 Örnek Bilirkişi Bilgisayar Mühendisi Sicil No: 1234')).toBe(true)
    expect(text).toContain('Sınırlılık: Bu liste yalnızca dosyadaki teknik alanlara dayanmaktadır')
    expect(text).toContain('DOSYA ÖZETİ')
    expect(text).toContain('Dosyada yazan')
    expect(text).toContain('Okunan')
    expect(text).toContain('Tekrar eden')
    expect(text).toContain('Tarih ve saatler Europe/Istanbul (UTC+3) dilimine göre gösterilmiştir.')
    expect(text).toContain('1 hat.xlsx 5 3 2 1 1')
    expect(text).toContain('TEKRAR EDEN SATIRLAR (MÜKERRER)')
    expect(text).toContain('Grup 1')
    expect(text).toContain('OKUNAMAYAN SATIRLAR')
    expect(text).toContain('Tarih çözümlenemedi.')
    expect(text).toContain('Raporun ekidir')
  })

  it('dosyanın bildirdiği tarih aralığını yazar', async () => {
    const withRange: EvidenceMeta[] = [
      {
        ...evidence[0],
        declaredRange: { start: '17/09/2023', end: '17/09/2025', hasTime: false }
      }
    ]
    const text = await docText(await generateDuplicateListDocx({ ...input, records, evidence: withRange }))

    expect(text).toContain('Dosyada bildirilen tarih aralığı 17.09.2023 – 17.09.2025 olarak tespit edilmiştir.')
  })

  it('aynı SHA-256 özetli dosyaları uyarır', async () => {
    const second: EvidenceMeta = { ...evidence[0], id: 'e2', name: 'ikinci.xlsx' }
    const text = await docText(
      await generateDuplicateListDocx({
        ...input,
        records: [
          rec({ id: 'a1', start: '2026-12-01T09:00:00.000Z', sourceFile: 'hat.xlsx' }),
          rec({ id: 'b1', start: '2026-12-01T09:00:00.000Z', sourceFile: 'ikinci.xlsx' })
        ],
        evidence: [evidence[0], second]
      })
    )

    expect(text).toContain('Aynı SHA-256 özetine sahip dosyalar: hat.xlsx ile ikinci.xlsx.')
    expect(text).toContain('dosyalar arasında tekilleştirme yapılmamıştır')
  })

  it('mükerrerleri hat numarasına göre ayırır; tek dosyada dosya sütunu koymaz', async () => {
    const recordsOf = (msisdn: string, counterpart: string, id: string) => [
      rec({ id: `${id}1`, msisdn, start: '2026-12-01T09:00:00.000Z', counterpart }),
      rec({ id: `${id}2`, msisdn, start: '2026-12-01T09:00:00.000Z', counterpart })
    ]

    const text = await docText(
      await generateDuplicateListDocx({
        ...input,
        records: [...recordsOf('05000000001', '05559000001', 'a'), ...recordsOf('05000000002', '05559000002', 'b')],
        evidence
      })
    )

    expect(text).toContain('1 — 0500 000 00 01 —')
    expect(text).toContain('2 — 0500 000 00 02 —')
    expect(text.match(/Tekrar eden dosya: hat\.xlsx/g)).toHaveLength(2)
    expect(text).toContain(
      'Bu numaranın kayıtlarında aynı bilgileri taşıyan 2 satır (1 grup) bulunmaktadır. Bunlardan 1 satırı fazla yazılmıştır.'
    )
    expect(text).toContain('# Tekrar grubu Kaç kez Satır Tarih/Saat Yön Tür Karşı numara Süre (sn)')
    expect(text).toContain('1 Grup 1 2 2')
    expect(text).not.toContain('# Dosya Tekrar grubu')
    expect(text).toContain('Giden Arama 0555 900 00 01')
    expect(text).not.toContain('Sesli')
    expect(text).not.toContain('Arayan')
    expect(text).not.toContain('Kaç kez Dosya')
  })

  it('aynı hatta iki dosyada mükerrer varsa dosya sütununu yazar', async () => {
    const second: EvidenceMeta = { ...evidence[0], id: 'e2', name: 'ikinci.xlsx' }
    const text = await docText(
      await generateDuplicateListDocx({
        ...input,
        records: [
          rec({ id: 'a1', start: '2026-12-01T09:00:00.000Z', sourceFile: 'hat.xlsx' }),
          rec({ id: 'a2', start: '2026-12-01T09:00:00.000Z', sourceFile: 'hat.xlsx' }),
          rec({ id: 'b1', start: '2026-12-01T09:00:00.000Z', sourceFile: 'ikinci.xlsx' }),
          rec({ id: 'b2', start: '2026-12-01T09:00:00.000Z', sourceFile: 'ikinci.xlsx' })
        ],
        evidence: [evidence[0], second]
      })
    )

    expect(text).toContain('Tekrar eden dosyalar: hat.xlsx, ikinci.xlsx')
    expect(text).toContain('# Dosya Tekrar grubu Kaç kez Satır Tarih/Saat Yön Tür Karşı numara Süre (sn)')
    expect(text).toContain('1 hat.xlsx Grup 1 2 2')
    expect(text).toContain('3 ikinci.xlsx Grup 2 2')
  })

  it('yalnızca mükerrer satırların dosyalarını başlıkta gösterir', async () => {
    const second: EvidenceMeta = { ...evidence[0], id: 'e2', name: 'ikinci.xlsx' }
    const text = await docText(
      await generateDuplicateListDocx({
        ...input,
        records: [
          rec({ id: 'a1', start: '2026-12-01T09:00:00.000Z', sourceFile: 'hat.xlsx' }),
          rec({ id: 'a2', start: '2026-12-01T09:00:00.000Z', sourceFile: 'hat.xlsx' }),
          rec({ id: 'b1', start: '2026-12-02T09:00:00.000Z', sourceFile: 'ikinci.xlsx', counterpart: '05551112244' })
        ],
        evidence: [evidence[0], second]
      })
    )

    expect(text).toContain('Tekrar eden dosya: hat.xlsx')
    expect(text).not.toContain('Tekrar eden dosya: hat.xlsx, ikinci.xlsx')
    expect(text).not.toContain('# Dosya Tekrar grubu')
  })

  it('belge başlığını mükerrer durumuna göre yazar', async () => {
    const withDuplicates = await docCore(await generateDuplicateListDocx({ ...input, records, evidence }))
    const withoutDuplicates = await docCore(
      await generateDuplicateListDocx({ ...input, records: [rec({ start: '2026-12-01T09:00:00.000Z' })], evidence })
    )

    expect(withDuplicates).toContain('Mükerrer Kayıtlar Listesi')
    expect(withoutDuplicates).toContain('Mükerrer Kayıt Kontrol Listesi')
  })

  it('hatları dosya özetindeki sıraya göre dizer', async () => {
    const second: EvidenceMeta = { ...evidence[0], id: 'e2', name: 'ikinci.xlsx' }
    const text = await docText(
      await generateDuplicateListDocx({
        ...input,
        records: [
          rec({ id: 'b1', msisdn: '05000000009', start: '2026-12-01T09:00:00.000Z', sourceFile: 'ikinci.xlsx' }),
          rec({ id: 'b2', msisdn: '05000000009', start: '2026-12-01T09:00:00.000Z', sourceFile: 'ikinci.xlsx' }),
          rec({ id: 'a1', msisdn: '05000000002', start: '2026-12-01T09:00:00.000Z' }),
          rec({ id: 'a2', msisdn: '05000000002', start: '2026-12-01T09:00:00.000Z' })
        ],
        evidence: [evidence[0], second]
      })
    )

    expect(text.indexOf('1 — 0500 000 00 02')).toBeLessThan(text.indexOf('2 — 0500 000 00 09'))
  })

  it('SMS kayıtlarındaki tekrarları da belirtir', async () => {
    const sms = { type: 'SMS' as const, direction: 'SMS-MO' as const, durationSec: 0 }
    const text = await docText(
      await generateDuplicateListDocx({
        ...input,
        records: [
          rec({ id: 'v1', start: '2026-12-01T09:00:00.000Z', counterpart: '05559000001' }),
          rec({ id: 'v2', start: '2026-12-01T09:00:00.000Z', counterpart: '05559000001' }),
          rec({ id: 's1', start: '2026-12-01T10:00:00.000Z', counterpart: '05559000002', ...sms }),
          rec({ id: 's2', start: '2026-12-01T10:00:00.000Z', counterpart: '05559000002', ...sms })
        ],
        evidence
      })
    )

    expect(text).toContain('Bunların 2 satırı arama, 2 satırı SMS kaydıdır.')
    expect(text).toContain('SMS')
  })

  it('tablo satır yüksekliğini ayrıntılı dökümle aynı tutar', async () => {
    const xml = await docXml(await generateDuplicateListDocx({ ...input, records, evidence }))

    expect(xml).toContain(`<w:trHeight w:val="${COMPACT_ROW_HEIGHT}" w:hRule="exact"/>`)
  })

  it('tekrar eden ve okunamayan satır yoksa bunu yazar', async () => {
    const text = await docText(
      await generateDuplicateListDocx({
        ...input,
        records: [rec({ id: 'a', start: '2026-12-01T09:00:00.000Z' })],
        evidence: [{ ...evidence[0], declaredCount: 1, parsedRows: 1, skippedRows: [] }]
      })
    )

    expect(text).toContain('MÜKERRER KAYIT KONTROL LİSTESİ')
    expect(text).toContain('Raporun eki değildir; kontrol amaçlıdır.')
    expect(text).toContain('Tekrar eden satır bulunmuyor.')
    expect(text).not.toContain('OKUNAMAYAN SATIRLAR')
  })

  it('dosyada yazan sayıyı ve okunan kaydı gösterir', async () => {
    const text = await docText(
      await generateDuplicateListDocx({
        ...input,
        records: [rec({ id: 'a', start: '2026-12-01T09:00:00.000Z' })],
        evidence: [{ ...evidence[0], declaredCount: 5, parsedRows: 0, skippedRows: [] }]
      })
    )

    expect(text).toContain('hat.xlsx 5 1 1 0 0')
  })
})
