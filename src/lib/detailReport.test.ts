import JSZip from 'jszip'
import { describe, expect, it } from 'vitest'
import type { CommunicationRecord, EvidenceMeta } from '../types'
import { DEFAULT_CRITERIA } from './criteria'
import { COMPACT_ROW_HEIGHT, DETAIL_ROW_LINE, generateDetailReportDocx, timeRange } from './detailReport'
import { textTwips } from './simpleReport'

function rec(part: Partial<CommunicationRecord> & { start: string }): CommunicationRecord {
  return {
    id: part.start + (part.counterpart || '') + (part.type || ''),
    msisdn: '05000000001',
    counterpart: '05551112233',
    direction: 'MO',
    type: 'VOICE',
    durationSec: 0,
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
    ...part
  }
}

const base = {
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
  timezone: 'UTC+3' as const,
  criteria: DEFAULT_CRITERIA
}

function readArrayBuffer(blob: Blob): Promise<ArrayBuffer> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result as ArrayBuffer)
    reader.onerror = () => reject(reader.error)
    reader.readAsArrayBuffer(blob)
  })
}

function decode(xml: string): string {
  return xml
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, '&')
    .replace(/&apos;/g, "'")
}

async function docXml(blob: Blob): Promise<string> {
  const zip = await JSZip.loadAsync(await readArrayBuffer(blob))
  return (await zip.file('word/document.xml')?.async('string')) || ''
}

async function docText(blob: Blob): Promise<string> {
  return decode((await docXml(blob)).replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ')
}

async function docCore(blob: Blob): Promise<string> {
  const zip = await JSZip.loadAsync(await readArrayBuffer(blob))
  return (await zip.file('docProps/core.xml')?.async('string')) || ''
}

const records = [
  ...Array.from({ length: 5 }, (_, index) => [
    rec({
      start: '2026-12-01T08:00:00.000Z',
      counterpart: `0555111000${index}`,
      durationSec: 30,
      sourceFile: 'a.xlsx'
    }),
    rec({
      start: '2026-12-01T09:00:00.000Z',
      counterpart: `0555111000${index}`,
      durationSec: 60,
      sourceFile: 'a.xlsx'
    })
  ]).flat(),
  rec({
    start: '2026-12-02T21:30:00.000Z',
    counterpart: '05559998877',
    durationSec: 200,
    sourceFile: 'a.xlsx'
  }),
  rec({
    start: '2026-12-02T23:10:00.000Z',
    counterpart: '05559998877',
    type: 'SMS',
    sourceFile: 'a.xlsx'
  })
]

describe('generateDetailReportDocx', () => {
  it('belge başlığını görünen adla yazar', async () => {
    const core = await docCore(await generateDetailReportDocx({ ...base, records: [] }))
    expect(core).toContain('Ayrıntılı Görüşme Listesi')
    expect(core).not.toContain('Ayrıntılı Döküm')
  })

  it('başlık, künye ve kriter satırlarını yazar', async () => {
    const blob = await generateDetailReportDocx({ ...base, records })
    const text = await docText(blob)

    expect(text).toContain('EK-1 — BİLİRKİŞİ RAPORUNA İLİŞKİN AYRINTILI GÖRÜŞME LİSTESİ')
    expect(text).toContain('MAHKEME: Ankara 5. Asliye Hukuk Mahkemesi — DOSYA NO: 2026/123')
    expect(text).toContain('BİLİRKİŞİ: Örnek Bilirkişi — RAPOR TARİHİ: 12.12.2026')
    expect(text).toContain(
      'Kriterler: Gece 22:00–07:00 — Uzun > 100 sn. Gece saatleri kırmızı, uzun görüşmeler sarı ile gösterilmiştir.'
    )

    const xml = await docXml(blob)
    expect(xml).toMatch(/<w:sz w:val="22"\/>[^]{0,200}BİLİRKİŞİ RAPORUNA İLİŞKİN AYRINTILI GÖRÜŞME LİSTESİ/)
    expect(xml).toMatch(/<w:sz w:val="18"\/>[^]{0,200}MAHKEME:/)
    expect(xml).toMatch(/<w:b\/>[^]{0,200}MAHKEME:/)
    expect(xml).toMatch(/<w:b\/>[^]{0,200}DOSYA NO:/)
    expect(xml).toMatch(/<w:b\/>[^]{0,200}BİLİRKİŞİ:/)
    expect(xml).toMatch(/<w:b\/>[^]{0,200}RAPOR TARİHİ:/)
    expect(xml).toMatch(/<w:sz w:val="18"\/>[^]{0,200}BİLİRKİŞİ:/)
  })

  it('dosyanın bildirdiği tarih aralığını kayıtların ilk/son tarihinden ayrı yazar', async () => {
    const evidence: EvidenceMeta[] = [
      {
        id: 'e1',
        name: 'a.xlsx',
        kind: 'xlsx',
        size: 1024,
        sha256: 'abc',
        importedAt: '2026-12-12T09:00:00.000Z',
        declaredRange: { start: '17/09/2023', end: '17/09/2025', hasTime: false }
      }
    ]
    const text = await docText(await generateDetailReportDocx({ ...base, records, evidence }))

    expect(text).toContain('Dosyada bildirilen tarih aralığı 17.09.2023 – 17.09.2025 olarak tespit edilmiştir.')
    expect(text).toContain('01.12.2026')
  })

  it('her dosya için telefon, operatör, dosya adı ve kayıt tablosunu yazar', async () => {
    const blob = await generateDetailReportDocx({ ...base, records })
    const text = await docText(blob)

    expect(text).toMatch(/1 — Telefon: 0500 000 00 01 — Operatör: \S+/)
    expect(text).toContain('Dosya: a.xlsx')

    const xml = await docXml(blob)
    expect(xml).toMatch(/<w:sz w:val="20"\/>[^]{0,200}1 — Telefon:/)
    expect(xml).toMatch(/<w:sz w:val="18"\/>[^]{0,200}En Çok Görüşülen/)
    for (const header of ['Toplam kayıt', 'Arama', 'SMS', 'Veri', 'Gece', 'Uzun (> 100 sn)']) {
      expect(text).toContain(header)
    }
  })

  it('üst bilgiye dosya numarasını, alt bilgiye sayfa numarasını yazar', async () => {
    const blob = await generateDetailReportDocx({ ...base, records })
    const zip = await JSZip.loadAsync(await readArrayBuffer(blob))
    const header = (await zip.file('word/header1.xml')?.async('string')) || ''
    const footer = (await zip.file('word/footer1.xml')?.async('string')) || ''

    expect(header).toContain('DOSYA NO: 2026/123')
    expect(header).toContain('BİLİRKİŞİ RAPORU')
    expect(footer).toContain('PAGE')
    expect(footer).toContain('NUMPAGES')
  })

  it('en çok görüşülen numara tablosunda başlıkları tek satıra sığdırır', async () => {
    const blob = await generateDetailReportDocx({ ...base, records })
    const xml = await docXml(blob)
    const table = [...xml.matchAll(/<w:tbl>[\s\S]*?<\/w:tbl>/g)]
      .map((match) => match[0])
      .find((item) => item.includes('Gece (Arama / SMS)') && item.includes('İlk'))

    expect(table).toBeTruthy()
    const widths = [...table!.matchAll(/<w:gridCol[^>]*w:w="(\d+)"/g)].map((match) => Number(match[1]))
    const headerRow = [...table!.matchAll(/<w:tr[ >][\s\S]*?<\/w:tr>/g)][0][0]
    const cells = [...headerRow.matchAll(/<w:tc>[\s\S]*?<\/w:tc>/g)].map((match) =>
      match[0].replace(/<[^>]+>/g, '').trim()
    )

    expect(cells).toHaveLength(widths.length)
    cells.forEach((text, index) => {
      expect({ text, fits: widths[index] >= textTwips(text, 8) + 160 }).toEqual({ text, fits: true })
    })
  })

  it('en çok konuşulan 5 numarayı ve numara bazında dökümü sırayla verir', async () => {
    const blob = await generateDetailReportDocx({ ...base, records })
    const text = await docText(blob)
    const order = [
      'Toplam kayıt',
      'En Çok Görüşülen 5 Numara',
      'Numara Bazında Döküm — İlk 5',
      'İlk 5 Numara Dışındaki Gece İletişimi'
    ].map((item) => text.indexOf(item))

    expect(order.every((index) => index > -1)).toBe(true)
    expect([...order].sort((a, b) => a - b)).toEqual(order)
    expect(text).toContain('1 — Numara: 0555 111 00 00 — 2 kayıt (2 Arama, 0 SMS) · Toplam 90 sn')
  })

  it('tek sayma durumunu açıklar ve ayrı mükerrer bölümü açmaz', async () => {
    const dup = [
      rec({ start: '2026-12-01T08:00:00.000Z', counterpart: '05551110000', durationSec: 30, sourceFile: 'a.xlsx' }),
      rec({ start: '2026-12-01T08:00:00.000Z', counterpart: '05551110000', durationSec: 30, sourceFile: 'a.xlsx' })
    ]
    const silent = await docText(
      await generateDetailReportDocx({ ...base, records: dup, criteria: { ...DEFAULT_CRITERIA, dedupeDuplicates: false } })
    )
    const deduped = await docText(
      await generateDetailReportDocx({ ...base, records: dup, criteria: { ...DEFAULT_CRITERIA, dedupeDuplicates: true } })
    )

    expect(silent).not.toContain('tek kayıt sayılmıştır')
    expect(silent).toContain('Birebir aynı olan satırlarda 1 satır fazladır; sayımlar tüm satırlar üzerinden yapılmıştır.')
    expect(silent).toContain('1 — Numara: 0555 111 00 00 — 2 kayıt (2 Arama, 0 SMS) · Toplam 60 sn')
    expect(deduped).toContain('Birebir aynı olan satırlarda 1 satır fazladır; bu satırlar tek kayıt sayılmıştır.')
    expect(deduped).toContain('1 — Numara: 0555 111 00 00 — 1 kayıt (1 Arama, 0 SMS) · Toplam 30 sn')
    expect(deduped).toContain('EK-2 Mükerrer Kayıtlar Listesi')
    expect(deduped).not.toContain('MÜKERRER KAYITLAR')
  })

  it('gece bölümünde ilk 5 dışındaki numaraların gece kayıtlarını gruplar', async () => {
    const blob = await generateDetailReportDocx({ ...base, records })
    const text = await docText(blob)
    const night = text.slice(text.indexOf('İlk 5 Numara Dışındaki Gece İletişimi'))

    expect(night).toContain('1 — Numara: 0555 999 88 77 — 2 Gece Kaydı (1 Arama, 1 SMS) · Toplam 200 sn')
    expect(night).toContain('Yalnızca gece saatlerine denk gelen kayıtlar')
    expect(night).not.toContain('0555 111 00 00')
  })

  it('gece kaydını yumuşak kırmızı zemin, uzun görüşmeyi sarı zemin ile işaretler', async () => {
    const blob = await generateDetailReportDocx({ ...base, records })
    const xml = await docXml(blob)

    expect(xml).toMatch(/<w:shd w:fill="FFD9D9"\/>[^]{0,700}>00:30:00</)
    expect(xml).toMatch(/<w:shd w:fill="FFF2CC"\/>[^]{0,400}>200</)
    expect(xml).not.toMatch(/<w:shd w:fill="FFD9D9"\/>[^]{0,700}>11:00:00</)
    expect(xml).not.toContain('C00000')
  })

  it('döküm tablosunda numara, gece ve uzun sütunlarını dosya satır numarasıyla verir', async () => {
    const blob = await generateDetailReportDocx({ ...base, records })
    const text = await docText(blob)
    const start = text.indexOf('Numara Bazında Döküm')
    const detail = text.slice(start, start + 400)

    expect(detail).toContain('# Numara Tür Tarih Saat Süre (sn) Görüşme aralığı Gece Uzun')
    expect(detail).toMatch(/1 0555 111 00 00 Arama 01\.12\.2026 11:00:00 30 11:00:00 – 11:00:30/)
  })

  it('dar sayfa kenar boşluğu ve sayfa genişliğinde tablolar kullanır', async () => {
    const blob = await generateDetailReportDocx({ ...base, records })
    const xml = await docXml(blob)

    expect(xml).toContain('<w:pgMar w:top="900" w:right="850" w:bottom="900" w:left="850"')
    expect(xml).toContain('<w:tblW w:type="dxa" w:w="10206"/>')
  })

  it('seçilen operatörü hat başlığına yansıtır', async () => {
    const blob = await generateDetailReportDocx({
      ...base,
      records: [
        rec({ start: '2026-12-01T09:00:00.000Z', msisdn: '05321112233', sourceFile: 'hat.xlsx', durationSec: 60 })
      ],
      operators: { 'hat.xlsx': 'Vodafone' }
    })
    const text = await docText(blob)

    expect(text).toContain('Operatör: Vodafone')
    expect(text).not.toContain('Turkcell')
  })

  it('aynı hattın dosyalarını tek bölümde toplar', async () => {
    const fileRecords = (file: string, counterpart: string, id: string) => [
      rec({ id: `${id}1`, start: '2026-12-01T09:00:00.000Z', durationSec: 60, counterpart, sourceFile: file }),
      rec({ id: `${id}2`, start: '2026-12-01T09:00:00.000Z', durationSec: 60, counterpart, sourceFile: file })
    ]

    const blob = await generateDetailReportDocx({
      ...base,
      records: [...fileRecords('a.xlsx', '05559000001', 'a'), ...fileRecords('b.xlsx', '05559000002', 'b')],
      criteria: { ...DEFAULT_CRITERIA, dedupeDuplicates: true }
    })
    const text = await docText(blob)
    const xml = await docXml(blob)

    expect(text.match(/— Telefon: 0500 000 00 01 —/g)).toHaveLength(1)
    expect(text).not.toContain('2 — Telefon:')
    expect(text).toContain('Dosyalar: a.xlsx, b.xlsx')
    expect(text).toContain('0555 900 00 01')
    expect(text).toContain('0555 900 00 02')
    expect(text).toContain('# Dosya Numara Tür Tarih Saat Süre (sn) Görüşme aralığı Gece Uzun')
    expect(text).toContain('1 a.xlsx 0555 900 00 01')
    expect(text).toContain('1 b.xlsx 0555 900 00 02')
    expect(text).toContain('Tablodaki # kaynak dosyadaki veri satırı numarasıdır')
    expect(text).toContain('Dosyalarda birebir aynı olan satırlarda 2 satır fazladır; bu satırlar her dosya içinde tek kayıt sayılmıştır.')
    expect(text).not.toContain('MÜKERRER KAYITLAR')
  })

  it('farklı hatları ayrı bölümlerde gösterir', async () => {
    const recordsOf = (msisdn: string, counterpart: string, id: string) => [
      rec({ id: `${id}1`, msisdn, start: '2026-12-01T09:00:00.000Z', durationSec: 60, counterpart }),
      rec({ id: `${id}2`, msisdn, start: '2026-12-01T09:00:00.000Z', durationSec: 60, counterpart })
    ]

    const text = await docText(
      await generateDetailReportDocx({
        ...base,
        records: [...recordsOf('05000000001', '05559000001', 'a'), ...recordsOf('05000000002', '05559000002', 'b')],
        criteria: { ...DEFAULT_CRITERIA, dedupeDuplicates: true }
      })
    )

    const first = text.slice(text.indexOf('1 — Telefon:'), text.indexOf('2 — Telefon:'))
    const second = text.slice(text.indexOf('2 — Telefon:'))

    expect(first).toContain('0500 000 00 01')
    expect(first).toContain('0555 900 00 01')
    expect(first).not.toContain('0555 900 00 02')
    expect(second).toContain('0500 000 00 02')
    expect(second).toContain('0555 900 00 02')
  })

  it('mükerrer bölümü eklemez, yalnızca EK-2 notuna atıf yapar', async () => {
    const many = [
      rec({ id: 'm1a', start: '2026-12-01T08:00:00.000Z', durationSec: 60, counterpart: '05559000001' }),
      rec({ id: 'm1b', start: '2026-12-01T08:00:00.000Z', durationSec: 60, counterpart: '05559000001' })
    ]

    const text = await docText(
      await generateDetailReportDocx({
        ...base,
        records: [...records, ...many],
        criteria: { ...DEFAULT_CRITERIA, dedupeDuplicates: true }
      })
    )

    expect(text).toContain('EK-2 Mükerrer Kayıtlar Listesi')
    expect(text).not.toContain('MÜKERRER KAYITLAR')
    expect(text).not.toContain('M1 — Numara:')
  })

  it('sonunda tarih, bilirkişi adı ve unvanını yazar', async () => {
    const blob = await generateDetailReportDocx({ ...base, records })
    const text = await docText(blob)
    const xml = await docXml(blob)

    expect(text.trimEnd().endsWith('12.12.2026 Örnek Bilirkişi Bilgisayar Mühendisi Sicil No: 1234')).toBe(true)
    expect(xml).toMatch(/<w:jc w:val="right"\/>[^]{0,400}Örnek Bilirkişi/)
  })

  it('döküm tablolarını 8 punto, sıkı satır aralığı ve sabit satır yüksekliğiyle yazar', async () => {
    const blob = await generateDetailReportDocx({ ...base, records })
    const xml = await docXml(blob)

    expect(xml).toContain('<w:sz w:val="16"/>')
    expect(xml).toContain(`w:line="${DETAIL_ROW_LINE}"`)
    expect(xml).toContain(`<w:trHeight w:val="${COMPACT_ROW_HEIGHT}" w:hRule="exact"/>`)
  })

  it('gece yarısını geçen görüşmede aralığı kısa ve gün farkıyla yazar', () => {
    expect(
      timeRange(
        rec({ start: '2026-12-01T20:59:00.000Z', durationSec: 120 }),
        'Europe/Istanbul'
      )
    ).toBe('23:59:00 – 00:01:00 (+1 gün)')
  })

  it('numara dökümüne girmeyen veri ve diğer kayıtları ayrı bölümde gösterir', async () => {
    const text = await docText(
      await generateDetailReportDocx({
        ...base,
        records: [
          rec({ start: '2026-12-01T09:00:00.000Z', counterpart: '05551110001', durationSec: 60 }),
          rec({ start: '2026-12-01T10:00:00.000Z', counterpart: '05551110001', type: 'DATA', durationSec: 0 }),
          rec({ start: '2026-12-01T11:00:00.000Z', counterpart: '05551110002', type: 'DATA', durationSec: 0 }),
          rec({ start: '2026-12-01T12:00:00.000Z', counterpart: '', type: 'DATA', durationSec: 0 })
        ]
      })
    )

    expect(text).toContain('1 — Numara: 0555 111 00 01 — 2 kayıt (1 Arama, 0 SMS, 1 Veri)')
    expect(text).toContain('Numara Arama SMS Veri Toplam sn')
    expect(text).toContain('1 0555 111 00 01 1 0 1 60')
    expect(text).toContain('Veri 01.12.2026 13:00:00 0 — — —')
    expect(text).toContain('Veri ve Diğer Kayıtlar — 2')
    expect(text).toContain('Veri 01.12.2026 14:00:00 0 — — —')
    expect(text.indexOf('Veri ve Diğer Kayıtlar')).toBeGreaterThan(text.indexOf('Numara Bazında Döküm'))
    expect(text).toContain('Bu döküm, inceleme tercihi olarak her hattın en çok görüşülen numaralarından en fazla ilk 5 numarayı')
    expect(text).toContain('Tarih ve saatler Europe/Istanbul (UTC+3) dilimine göre gösterilmiştir.')
    expect(text).toContain('Sınırlılık: Bu döküm yalnızca dosyadaki teknik alanlara dayanmaktadır')
  })

  it('gece bölümünde üst tabloyla aynı numara sayısını dışlar', async () => {
    const text = await docText(
      await generateDetailReportDocx({
        ...base,
        criteria: { ...DEFAULT_CRITERIA, topCount: 2 },
        records: [
          ...Array.from({ length: 3 }, (_, index) =>
            rec({
              id: `a${index}`,
              start: `2026-12-01T${String(8 + index).padStart(2, '0')}:00:00.000Z`,
              counterpart: '05551110001',
              durationSec: 60
            })
          ),
          ...Array.from({ length: 2 }, (_, index) =>
            rec({
              id: `b${index}`,
              start: `2026-12-01T1${index}:00:00.000Z`,
              counterpart: '05551110002',
              durationSec: 60
            })
          ),
          rec({ id: 'c', start: '2026-12-01T21:30:00.000Z', counterpart: '05551110003', durationSec: 60 })
        ]
      })
    )

    expect(text).toContain('En Çok Görüşülen 2 Numara')
    expect(text).toContain('İlk 2 Numara Dışındaki Gece İletişimi')
    expect(text).toContain('1 — Numara: 0555 111 00 03 — 1 Gece Kaydı')
  })

  it('dosya yoksa yalnızca başlık ve künye yazar', async () => {
    const blob = await generateDetailReportDocx({ ...base, records: [] })
    const text = await docText(blob)

    expect(text).toContain('BİLİRKİŞİ RAPORUNA İLİŞKİN AYRINTILI GÖRÜŞME LİSTESİ')
    expect(text).not.toContain('Telefon:')
  })
})
