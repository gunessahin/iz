import JSZip from 'jszip'
import { describe, expect, it } from 'vitest'
import type { CommunicationRecord, EvidenceMeta } from '../types'
import { DEFAULT_CRITERIA } from './criteria'
import { generateSimpleReportDocx } from './simpleReport'

function rec(part: Partial<CommunicationRecord> & { start: string }): CommunicationRecord {
  return {
    id: part.start + (part.type || ''),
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
    sourceRow: 1,
    ...part
  }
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

async function docText(blob: Blob): Promise<string> {
  const zip = await JSZip.loadAsync(await readArrayBuffer(blob))
  const xml = (await zip.file('word/document.xml')?.async('string')) || ''
  return decode(xml.replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ')
}

async function docPart(blob: Blob, name: string): Promise<string> {
  const zip = await JSZip.loadAsync(await readArrayBuffer(blob))
  return (await zip.file(name)?.async('string')) || ''
}

async function docRows(blob: Blob): Promise<string[][]> {
  const zip = await JSZip.loadAsync(await readArrayBuffer(blob))
  const xml = (await zip.file('word/document.xml')?.async('string')) || ''
  return [...xml.matchAll(/<w:tr[ >][\s\S]*?<\/w:tr>/g)].map((row) =>
    [...row[0].matchAll(/<w:tc>[\s\S]*?<\/w:tc>/g)].map((c) => decode(c[0].replace(/<[^>]+>/g, '')).trim())
  )
}

async function docTableRows(blob: Blob, value: string): Promise<string[][]> {
  const zip = await JSZip.loadAsync(await readArrayBuffer(blob))
  const xml = (await zip.file('word/document.xml')?.async('string')) || ''
  return [...xml.matchAll(/<w:tr[ >][\s\S]*?<\/w:tr>/g)]
    .map((row) =>
      [...row[0].matchAll(/<w:tc>[\s\S]*?<\/w:tc>/g)].map((c) => decode(c[0].replace(/<[^>]+>/g, '')).trim())
    )
    .filter((cells) => cells.includes(value))
}

const PNG_1PX =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='

const base = {
  profile: { fullName: 'Örnek Bilirkişi', sicilNo: '1234', title: '', field: '', institution: '' },
  caseInfo: {
    court: '',
    fileNo: '2026/1',
    plaintiff: '',
    plaintiffRep: '',
    defendant: '',
    defendantRep: '',
    caseDate: '',
    caseSubject: '',
    assignmentDate: '',
    deadline: '',
    reportDate: '',
    assignmentSubject: '',
    material: ''
  },
  evidence: [],
  timezone: 'UTC+3' as const
}

describe('generateSimpleReportDocx künye ve bölümler', () => {
  const caseInfo = {
    court: 'Ankara 5. Asliye Hukuk Mahkemesi',
    fileNo: '2026/123',
    plaintiff: 'Ahmet Yılmaz',
    plaintiffRep: 'Av. Ayşe Demir',
    defendant: 'Mehmet Kaya',
    defendantRep: 'Av. Ali Şahin',
    caseDate: '2026-02-03',
    caseSubject: 'Tazminat',
    assignmentDate: '2026-03-04',
    deadline: '30 gün',
    reportDate: '2026-04-05',
    assignmentSubject: 'İletişim kayıtlarının incelenmesi talebi.',
    material: 'Bir adet CD içindeki HTS kayıtları.'
  }

  it('üst bilgiye dosya numarası ile rapor adını, alt bilgiye sayfa numarasını yazar', async () => {
    const blob = await generateSimpleReportDocx({
      ...base,
      caseInfo,
      records: [rec({ start: '2026-12-01T09:00:00.000Z' })],
      criteria: DEFAULT_CRITERIA
    })
    const header = decode(await docPart(blob, 'word/header1.xml'))
    const footer = decode(await docPart(blob, 'word/footer1.xml'))

    expect(header).toContain('DOSYA NO: 2026/123')
    expect(header).toContain('BİLİRKİŞİ RAPORU')
    expect(footer).toContain('PAGE')
    expect(footer).toContain('NUMPAGES')
  })

  it('üstte mahkeme adını, altında BİLİRKİŞİ RAPORU başlığını yazar', async () => {
    const blob = await generateSimpleReportDocx({
      ...base,
      caseInfo,
      records: [rec({ start: '2026-12-01T09:00:00.000Z' })],
      criteria: DEFAULT_CRITERIA
    })
    const text = await docText(blob)
    const court = text.indexOf('ANKARA 5. ASLİYE HUKUK MAHKEMESİ')
    const title = text.indexOf('BİLİRKİŞİ RAPORU')
    expect(court).toBeGreaterThan(-1)
    expect(title).toBeGreaterThan(court)
    expect(text).not.toContain('TEKNİK İNCELEME RAPORU')
  })

  it('rapor başlığını 12 punto yazar, bulgular ve sonuç bölümünü yeni sayfada başlatır', async () => {
    const blob = await generateSimpleReportDocx({
      ...base,
      caseInfo,
      records: [rec({ start: '2026-12-01T09:00:00.000Z' })],
      criteria: DEFAULT_CRITERIA
    })
    const zip = await JSZip.loadAsync(await readArrayBuffer(blob))
    const xml = (await zip.file('word/document.xml')?.async('string')) || ''
    expect(xml).toMatch(/<w:sz w:val="24"\/><w:szCs w:val="24"\/><\/w:rPr><w:t xml:space="preserve">BİLİRKİŞİ RAPORU/)
    expect(xml.match(/<w:pageBreakBefore\/>/g)?.length).toBe(2)
    expect(xml).toMatch(/<w:pageBreakBefore\/>[^]{0,200}BULGULAR/)
    expect(xml).toMatch(/<w:pageBreakBefore\/>[^]{0,200}SONUÇ/)
    expect(xml).not.toMatch(/<w:pageBreakBefore\/>[^]{0,200}(GÖREVLENDİRME|İNCELEME)/)
  })

  it('tek dosyada da bulgularda hat ve operatör başlığını yazar', async () => {
    const blob = await generateSimpleReportDocx({
      ...base,
      caseInfo,
      records: [rec({ start: '2026-12-01T09:00:00.000Z', durationSec: 60 })],
      criteria: DEFAULT_CRITERIA
    })
    const text = await docText(blob)
    const heading = text.search(/0500 000 00 01 — \S+/)
    expect(heading).toBeGreaterThan(text.indexOf('BULGULAR'))
    expect(heading).toBeLessThan(text.indexOf('Toplam kayıt'))
    expect(text).not.toContain('3.1 ')
    expect(text).not.toContain('Kaynak dosya:')
    expect(text).toContain('1 — 0500 000 00 01 — ')
    expect(text).toContain(
      'Bulgular, kaynak dosya bazında ayrı ayrı verilmiş; her dosyanın hatları ayrıca belirtilmiştir (1 hat).'
    )
  })

  it('aynı dosyadaki hatları ayrı bölümlerde ve ayrı ısı haritalarıyla gösterir', async () => {
    const png = Uint8Array.from(Buffer.from(PNG_1PX, 'base64'))
    const blob = await generateSimpleReportDocx({
      ...base,
      caseInfo,
      records: [
        rec({ msisdn: '05000000001', start: '2026-12-01T09:00:00.000Z', sourceFile: 'a.xlsx' }),
        rec({ msisdn: '05000000001', start: '2026-12-01T10:00:00.000Z', sourceFile: 'a.xlsx' }),
        rec({ msisdn: '05000000002', start: '2026-12-01T11:00:00.000Z', sourceFile: 'a.xlsx' })
      ],
      criteria: DEFAULT_CRITERIA,
      heatmapImages: [png, png]
    })
    const text = await docText(blob)
    const first = text.indexOf('1 — 0500 000 00 01 — ')
    const second = text.indexOf('2 — 0500 000 00 02 — ')

    expect(first).toBeGreaterThan(text.indexOf('BULGULAR'))
    expect(second).toBeGreaterThan(first)
    expect(text.slice(first, second)).toContain('İnceleme, bu bölümde yer alan 2 kayıt')
    expect(text.slice(second)).toContain('İnceleme, bu bölümde yer alan 1 kayıt')

    const xml = await docPart(blob, 'word/document.xml')
    expect(xml).toMatch(/<w:pageBreakBefore\/>[^]{0,400}2 — 0500 000 00 02/)

    const zip = await JSZip.loadAsync(await readArrayBuffer(blob))
    const media = Object.keys(zip.files).filter((name) => name.startsWith('word/media/') && name.endsWith('.png'))
    expect(media).toHaveLength(2)
  })

  it('hat ve operatör başlığının altına çizgi koymaz', async () => {
    const blob = await generateSimpleReportDocx({
      ...base,
      caseInfo,
      records: [rec({ start: '2026-12-01T09:00:00.000Z', durationSec: 60 })],
      criteria: DEFAULT_CRITERIA
    })
    const xml = await docPart(blob, 'word/document.xml')
    const paragraph = [...xml.matchAll(/<w:p[ >][\s\S]*?<\/w:p>/g)]
      .map((match) => match[0])
      .find((item) => item.includes('0500 000 00 01'))
    expect(paragraph).toBeTruthy()
    expect(paragraph).not.toContain('w:pBdr')
  })

  it('inceleme paragrafını girintili ve iki yana yaslı yazar', async () => {
    const blob = await generateSimpleReportDocx({
      ...base,
      caseInfo,
      records: [rec({ start: '2026-12-01T09:00:00.000Z', durationSec: 60 })],
      criteria: DEFAULT_CRITERIA
    })
    const xml = await docPart(blob, 'word/document.xml')
    const paragraph = [...xml.matchAll(/<w:p[ >][\s\S]*?<\/w:p>/g)]
      .map((match) => match[0])
      .find((item) => item.includes('İnceleme, bu bölümde yer alan'))
    expect(paragraph).toBeTruthy()
    expect(paragraph).toContain('w:firstLine="709"')
    expect(paragraph).toContain('w:jc w:val="both"')
  })

  it('gövde paragraflarında satır aralığını %135 uygular', async () => {
    const blob = await generateSimpleReportDocx({
      ...base,
      caseInfo,
      records: [rec({ start: '2026-12-01T09:00:00.000Z', durationSec: 60 })],
      criteria: DEFAULT_CRITERIA
    })
    const xml = await docPart(blob, 'word/document.xml')
    const paragraph = [...xml.matchAll(/<w:p[ >][\s\S]*?<\/w:p>/g)]
      .map((match) => match[0])
      .find((item) => item.includes('İnceleme, bu bölümde yer alan'))
    expect(paragraph).toContain('w:line="324"')
  })

  it('dar sayfa kenar boşluğu ve sayfa genişliğinde tablolar kullanır', async () => {
    const blob = await generateSimpleReportDocx({
      ...base,
      caseInfo,
      records: [rec({ start: '2026-12-01T09:00:00.000Z' })],
      criteria: DEFAULT_CRITERIA
    })
    const zip = await JSZip.loadAsync(await readArrayBuffer(blob))
    const xml = (await zip.file('word/document.xml')?.async('string')) || ''
    expect(xml).toContain('<w:pgMar w:top="900" w:right="850" w:bottom="900" w:left="850"')
    expect(xml).toContain('<w:tblW w:type="dxa" w:w="10206"/>')
  })

  it('bulgular özet tablosu diğer tablolarla aynı satır yüksekliğini kullanır', async () => {
    const records = [
      rec({ counterpart: '05551112233', start: '2026-12-01T09:00:00.000Z', durationSec: 120 }),
      rec({ counterpart: '05554445566', start: '2026-12-02T10:00:00.000Z', type: 'SMS' })
    ]
    const blob = await generateSimpleReportDocx({ ...base, caseInfo, records, criteria: DEFAULT_CRITERIA })
    const zip = await JSZip.loadAsync(await readArrayBuffer(blob))
    const xml = (await zip.file('word/document.xml')?.async('string')) || ''
    const rows = xml.split('<w:tr>').slice(1)
    const summaryRow = rows.find((row) => row.includes('Toplam kayıt')) || ''
    const counterpartRow = rows.find((row) => row.includes('Toplam sn')) || ''
    expect(summaryRow).toMatch(/<w:trHeight w:val="420"/)
    expect(counterpartRow).toMatch(/<w:trHeight w:val="420"/)
    expect(xml).not.toMatch(/<w:trHeight w:val="200"/)
  })

  it('tablo başlıklarında arka plan zemini kullanmaz', async () => {
    const records = [
      rec({ counterpart: '05551112233', start: '2026-12-01T09:00:00.000Z', durationSec: 120 }),
      rec({ counterpart: '05551112233', start: '2026-12-01T23:00:00.000Z', durationSec: 60 }),
      rec({ counterpart: '05554445566', start: '2026-12-02T10:00:00.000Z', type: 'SMS' })
    ]
    const blob = await generateSimpleReportDocx({ ...base, caseInfo, records, criteria: DEFAULT_CRITERIA })
    const zip = await JSZip.loadAsync(await readArrayBuffer(blob))
    const xml = (await zip.file('word/document.xml')?.async('string')) || ''
    expect(xml).not.toContain('DEEBF7')
    expect(xml).not.toMatch(/<w:shd[^>]*w:fill="(?!auto)/)
  })

  it('künye tablosunda zemin yok, sütunlar 30/70, yazı siyah', async () => {
    const blob = await generateSimpleReportDocx({
      ...base,
      caseInfo,
      records: [rec({ start: '2026-12-01T09:00:00.000Z' })],
      criteria: DEFAULT_CRITERIA
    })
    const zip = await JSZip.loadAsync(await readArrayBuffer(blob))
    const xml = (await zip.file('word/document.xml')?.async('string')) || ''
    const künye = xml.slice(xml.indexOf('DOSYA NO'), xml.indexOf('GÖREVLENDİRME KONUSU'))
    expect(künye).not.toContain('<w:shd')
    expect(künye).toContain(`<w:tcW w:type="dxa" w:w="${Math.round(10206 * 0.3)}"/>`)
    expect(künye).toContain(`<w:tcW w:type="dxa" w:w="${Math.round(10206 * 0.7)}"/>`)
    expect(künye).toContain('<w:color w:val="000000"/>')
    expect(künye).not.toContain('666666')
  })

  it('künye alanlarını sırayla ve değerleriyle yazar', async () => {
    const blob = await generateSimpleReportDocx({
      ...base,
      caseInfo,
      records: [rec({ start: '2026-12-01T09:00:00.000Z' })],
      criteria: DEFAULT_CRITERIA
    })
    const rows = await docRows(blob)
    const labels = [
      'DOSYA NO',
      'DAVACI',
      'DAVACI VEKİLİ',
      'DAVALI',
      'DAVALI VEKİLİ',
      'DAVA TARİHİ',
      'DAVA KONUSU',
      'GÖREVLENDİRME TARİHİ',
      'VERİLEN SÜRE',
      'RAPOR TARİHİ'
    ]
    const found = rows.filter((cells) => labels.includes(cells[0]))
    expect(found.map((cells) => cells[0])).toEqual(labels)
    expect(found.map((cells) => cells[1])).toEqual([
      '2026/123',
      'Ahmet Yılmaz',
      'Av. Ayşe Demir',
      'Mehmet Kaya',
      'Av. Ali Şahin',
      '03.02.2026',
      'Tazminat',
      '04.03.2026',
      '30 gün',
      '05.04.2026'
    ])
  })

  it('görevlendirme konusu, inceleme materyali, bulgular ve sonuç sırasını korur', async () => {
    const blob = await generateSimpleReportDocx({
      ...base,
      caseInfo,
      records: [rec({ start: '2026-12-01T09:00:00.000Z' })],
      criteria: DEFAULT_CRITERIA
    })
    const text = await docText(blob)
    const order = ['GÖREVLENDİRME KONUSU', 'İNCELEME MATERYALİ', 'BULGULAR', 'SONUÇ'].map((heading) =>
      text.indexOf(heading)
    )
    expect(order.every((index) => index > -1)).toBe(true)
    expect([...order].sort((a, b) => a - b)).toEqual(order)
    expect(text).toContain('İletişim kayıtlarının incelenmesi talebi.')
    expect(text).toContain('Bir adet CD içindeki HTS kayıtları.')
    expect(text).toContain('Bulgular yalnızca dosyadaki teknik alanlara dayanmaktadır')
  })

  it('sonuç bölümünde sayısal özeti, inceleme maddelerini ve kapanış cümlesini yazar', async () => {
    const nightExtra = [
      ...Array.from({ length: 5 }, (_, index) => [
        rec({ start: '2026-12-01T09:00:00.000Z', counterpart: `0555111000${index}`, durationSec: 60, id: `a${index}` }),
        rec({ start: '2026-12-01T10:00:00.000Z', counterpart: `0555111000${index}`, durationSec: 60, id: `b${index}` })
      ]).flat(),
      rec({ start: '2026-12-02T00:30:00.000Z', counterpart: '05559998877', durationSec: 200, id: 'gece' })
    ]
    const blob = await generateSimpleReportDocx({
      ...base,
      caseInfo,
      records: nightExtra,
      criteria: DEFAULT_CRITERIA,
      heatmapImages: [Uint8Array.from(Buffer.from(PNG_1PX, 'base64'))]
    })
    const text = await docText(blob)

    expect(text).toContain(
      '0500 000 00 01 (Türk Telekom) numaralı hatta ait toplam 11 kayıt (11 arama, 0 SMS) incelenmiştir.'
    )
    expect(text).toContain('görüşme yoğunluğunu gösteren ısı haritaları hazırlanmıştır')
    expect(text).toContain('gece saatlerindeki (22:00–07:00) görüşmeler ile 100 saniyeyi aşan görüşmeler tespit edilmiştir')
    expect(text).toContain('en fazla gece görüşmesi yapılan ilk 10 numara belirlenmiştir')
    expect(text).toContain('Ayrıca rapor ekinde aşağıdaki ayrıntılı dökümler yer almaktadır:')
    expect(text).toContain(
      'İşbu rapor ve eki, yukarıda belirtilen inceleme ve değerlendirmeler neticesinde hazırlanmış olup, Sayın ' +
        'Mahkemenizin takdir ve değerlendirmelerine saygıyla arz olunur.'
    )
  })

  it('sonuç bölümünde kayıt toplamlarını ve sınırlılık uyarısını yazar', async () => {
    const blob = await generateSimpleReportDocx({
      ...base,
      caseInfo,
      records: [rec({ start: '2026-12-01T09:00:00.000Z', durationSec: 60 })],
      criteria: DEFAULT_CRITERIA
    })
    const text = await docText(blob)

    expect(text).toContain('toplam 1 kayıt (1 arama, 0 SMS) incelenmiştir.')
    expect(text).toContain('Sınırlılık: Bulgular yalnızca dosyadaki teknik alanlara dayanmaktadır')
    expect(text).toContain('Kayıtların doğruluğu sunulan dosyanın doğruluğuna bağlıdır.')
    expect(text).not.toContain('gözden geçirilip imzalanmalıdır')
  })

  it('gece aramalarının toplam süresini ve giden kayıt notunu yazar', async () => {
    const blob = await generateSimpleReportDocx({
      ...base,
      caseInfo,
      records: [rec({ start: '2026-12-01T22:30:00.000Z', durationSec: 90 })],
      criteria: DEFAULT_CRITERIA
    })
    const text = await docText(blob)

    expect(text).toContain(
      'Dosyada yalnızca giden arama/SMS kayıtları bulunmaktadır; gelen yönlü kayıt dosyada yer almamaktadır.'
    )
    expect(text).toContain('Gece saatlerinde 1 arama kaydı bulunmaktadır.')
    expect(text).toContain('Gece saatlerinde yapılan aramaların toplam süresi 1 dk 30 sn.')
  })

  it('sonuç bölümünü madde işareti yerine paragraf olarak yazar', async () => {
    const blob = await generateSimpleReportDocx({
      ...base,
      caseInfo,
      records: [rec({ start: '2026-12-01T09:00:00.000Z', durationSec: 60 })],
      criteria: DEFAULT_CRITERIA
    })
    const xml = await docPart(blob, 'word/document.xml')
    const conclusion = xml.slice(xml.indexOf('SONUÇ'))

    expect(conclusion).not.toContain('w:numPr')
    expect(conclusion).toContain('w:firstLine="709"')
  })

  it('seçilen operatörü hat başlığına, künye tablosuna ve inceleme metnine yansıtır', async () => {
    const blob = await generateSimpleReportDocx({
      ...base,
      caseInfo,
      records: [
        rec({ start: '2026-12-01T09:00:00.000Z', msisdn: '05321112233', sourceFile: 'hat.xlsx', durationSec: 60 })
      ],
      criteria: DEFAULT_CRITERIA,
      operators: { 'hat.xlsx': 'Vodafone' }
    })
    const text = await docText(blob)

    expect(text).toContain('0532 111 22 33 — Vodafone')
    expect(text).toContain('0532 111 22 33 (Vodafone)')
    expect(text).not.toContain('Turkcell')
  })

  it('sonuç maddelerini nokta yerine çizgi ile yazar', async () => {
    const blob = await generateSimpleReportDocx({
      ...base,
      caseInfo,
      records: [rec({ start: '2026-12-01T09:00:00.000Z', durationSec: 60 })],
      criteria: DEFAULT_CRITERIA
    })
    const xml = await docPart(blob, 'word/document.xml')
    const conclusion = xml.slice(xml.indexOf('SONUÇ'))

    expect(conclusion).not.toContain('w:numPr')
    expect(conclusion).toContain('>–<')
    expect(conclusion).toContain('<w:tab/>')
  })

  it('kapanış cümlesini sunulan makama göre yazar', async () => {
    const cases: Array<[string, string]> = [
      ['Ankara 5. Asliye Hukuk Mahkemesi', 'olup, Sayın Mahkemenizin takdir ve değerlendirmelerine saygıyla arz olunur.'],
      ['Ankara Cumhuriyet Başsavcılığı', 'olup bilgilerinize sunulmak üzere saygıyla arz olunur.'],
      ['İl Emniyet Müdürlüğü', 'olup bilgilerinize sunulmuştur.'],
      ['', 'olup saygıyla sunulur.']
    ]

    for (const [court, expected] of cases) {
      const blob = await generateSimpleReportDocx({
        ...base,
        caseInfo: { ...caseInfo, court },
        records: [rec({ start: '2026-12-01T09:00:00.000Z', durationSec: 60 })],
        criteria: DEFAULT_CRITERIA
      })
      const text = await docText(blob)
      expect(text).toContain(`neticesinde hazırlanmış ${expected}`)
      if (!court) expect(text).toContain('SAYIN HÂKİMLİĞE')
    }
  })

  it('gece dışı numara yoksa gece maddesini ve ek maddesini yazmaz', async () => {
    const blob = await generateSimpleReportDocx({
      ...base,
      caseInfo,
      records: [rec({ start: '2026-12-01T09:00:00.000Z', durationSec: 60 })],
      criteria: DEFAULT_CRITERIA
    })
    const text = await docText(blob)

    expect(text).not.toContain('en fazla gece görüşmesi yapılan')
    expect(text).not.toContain('gece saatlerinde görüşülen numaralara ait ayrıntılı görüşme dökümleri')
    expect(text).toContain('Her hat için en çok görüşülen numaralara ait ayrıntılı görüşme dökümleri (en fazla ilk 5 numara).')
  })

  it('sonunda tarih, bilirkişi adı ve unvanını alt alta yazar', async () => {
    const blob = await generateSimpleReportDocx({
      ...base,
      profile: { fullName: 'Örnek Bilirkişi', sicilNo: '1234', title: 'Bilgisayar Mühendisi', field: 'Oda sicil 77', institution: '' },
      caseInfo,
      records: [rec({ start: '2026-12-01T09:00:00.000Z' })],
      criteria: DEFAULT_CRITERIA
    })
    const text = await docText(blob)
    const rows = await docRows(blob)
    expect(rows.some((cells) => ['Ad Soyad', 'Unvan', 'Sicil No', 'Ek'].includes(cells[0]))).toBe(false)
    expect(text.trimEnd().endsWith('05.04.2026 Örnek Bilirkişi Bilgisayar Mühendisi Sicil No: 1234 Oda sicil 77 EK-1: Ayrıntılı Görüşme Listesi')).toBe(true)
    expect(text).toContain('Sicil No: 1234')
    expect(text).toContain('Oda sicil 77')
    expect(text).not.toContain('İmza')

    const xml = await docPart(blob, 'word/document.xml')
    expect(xml).toMatch(/<w:b\/>[^]{0,120}EK-1: /)
    expect(xml).toMatch(/<w:jc w:val="left"\/>[^]{0,160}EK-1: /)
  })

  it('inceleme materyalinde dosya, numara, operatör, kayıt ve tarih aralığını listeler', async () => {
    const blob = await generateSimpleReportDocx({
      ...base,
      caseInfo,
      records: [
        rec({ msisdn: '05000002001', start: '2026-12-01T09:00:00.000Z', sourceFile: 'a.xlsx' }),
        rec({ msisdn: '05000002001', start: '2026-12-03T20:00:00.000Z', sourceFile: 'a.xlsx' }),
        rec({ msisdn: '05321112233', start: '2026-12-02T10:00:00.000Z', sourceFile: 'b.xlsx' })
      ],
      evidence: [
        { id: 'e1', name: 'a.xlsx', size: 10, sha256: 'abc123', importedAt: '2026-12-01T09:00:00.000Z', kind: 'XLSX' },
        { id: 'e2', name: 'b.xlsx', size: 10, sha256: 'def456', importedAt: '2026-12-02T10:00:00.000Z', kind: 'XLSX' }
      ],
      criteria: DEFAULT_CRITERIA
    })
    const rows = await docRows(blob)
    const headerIndex = rows.findIndex((cells) => cells[1] === 'Kaynak / Dosya')
    expect(rows[headerIndex]).toEqual(['#', 'Kaynak / Dosya', 'Telefon', 'Operatör', 'Kayıt', 'İlk', 'Son'])
    expect(rows[headerIndex + 1]).toEqual(['1', 'a.xlsx', '0500 000 20 01', 'Türk Telekom', '2', '01.12.2026', '03.12.2026'])
    expect(rows[headerIndex + 2]).toEqual(['2', 'b.xlsx', '0532 111 22 33', 'Turkcell', '1', '02.12.2026', '02.12.2026'])

    const text = await docText(blob)
    expect(text).toContain('Ham dosyalar değiştirilmeden incelenmiştir. SHA-256 özetleri:')
    expect(text).toContain('a.xlsx: abc123')
    expect(text).toContain('b.xlsx: def456')
    expect(text).toContain('Bu rapor, aynı davaya ait 2 kaynak dosyayı birlikte kapsar.')
    const xml = await docPart(blob, 'word/document.xml')
    expect(xml).toMatch(/<w:sz w:val="16"\/>[^]{0,200}Bu rapor, aynı davaya ait 2 kaynak dosyayı birlikte kapsar\./)
  })

  it('saat dilimini, okunamayan satırları, OCR bilgisini ve operatör kaynağını yazar', async () => {
    const blob = await generateSimpleReportDocx({
      ...base,
      caseInfo,
      records: [rec({ start: '2026-12-01T09:00:00.000Z', sourceFile: 'a.pdf' })],
      evidence: [
        {
          id: 'e1',
          name: 'a.pdf',
          size: 10,
          sha256: 'abc123',
          importedAt: '2026-12-01T09:00:00.000Z',
          kind: 'PDF',
          declaredCount: 2,
          parsedRows: 1,
          skippedRows: [{ row: 7, reason: 'Tarih çözümlenemedi.', preview: 'okunamayan satır' }],
          usedOcr: true
        }
      ],
      criteria: DEFAULT_CRITERIA
    })
    const text = await docText(blob)

    expect(text).toContain('Kaynak dosyadaki tarih ve saatler Türkiye saatidir; rapor da Europe/Istanbul (UTC+3) diliminde gösterilmiştir.')
    expect(text).toContain('a.pdf: bildirilen 2, okunan 1, atlanan 1.')
    expect(text).toContain('Okunamayan satır 7: Tarih çözümlenemedi.')
    expect(text).toContain('OCR kullanılan dosyalar: a.pdf.')
    expect(text).toContain('Operatör bilgileri, dosyada belirtildiği veya yükleme sırasında seçildiği şekilde gösterilmiştir.')
    expect(text).toContain('Ham dosyalar değiştirilmeden incelenmiştir. SHA-256 özetleri:')
    expect(text).toContain('Okunamayan satırlar raporda ayrıca belirtilmiştir.')
    expect(text).toContain('OCR ile okunan verilerde doğruluk, taranmış belgenin kalitesine bağlıdır.')
  })
})

describe('generateSimpleReportDocx ölçüt tablosu', () => {
  it('varsayılan ölçütlerle numara özetini yazar', async () => {
    const records = [
      rec({ start: '2026-12-01T20:00:00.000Z', durationSec: 60 }),
      rec({ start: '2026-12-02T06:00:00.000Z', durationSec: 150 }),
      rec({ start: '2026-12-02T20:30:00.000Z', type: 'SMS' })
    ]
    const blob = await generateSimpleReportDocx({ ...base, records, criteria: DEFAULT_CRITERIA })
    const text = await docText(blob)

    expect(text).toContain('En çok görüşülen numaralar')
    expect(text).toContain('en çok görüşülen numaraya ait bilgiler aşağıda listelenmiştir.')
    expect(text).toContain('En çok görüşülen 1 numara gösterilmiştir')
    for (const header of ['Numara', 'Arama', 'SMS', 'Veri', 'Toplam sn', 'Gece (Arama / SMS)', 'Uzun', 'İlk', 'Son']) {
      expect(text).toContain(header)
    }
  })

  it('en çok görüşülen numaranın arama ve SMS sayısını parantez içinde verir', async () => {
    const records = [
      rec({ start: '2026-12-01T09:00:00.000Z', durationSec: 60 }),
      rec({ start: '2026-12-01T10:00:00.000Z', durationSec: 60 }),
      rec({ start: '2026-12-01T11:00:00.000Z', durationSec: 60 }),
      rec({ start: '2026-12-01T12:00:00.000Z', type: 'SMS' }),
      rec({ start: '2026-12-01T13:00:00.000Z', type: 'SMS' }),
      rec({ start: '2026-12-02T09:00:00.000Z', counterpart: '05559998877', durationSec: 30 }),
      rec({ start: '2026-12-02T10:00:00.000Z', counterpart: '05559998877', durationSec: 30 })
    ]
    const blob = await generateSimpleReportDocx({ ...base, records, criteria: DEFAULT_CRITERIA })
    const text = await docText(blob)

    expect(text).toContain('numarasıyla 3 arama kaydı ve 2 SMS kaydı bulunmaktadır')
    expect(text).not.toContain('görüşme (arama ve SMS)')
  })

  it('SMS yoksa SMS kaydı bulunmadığını yazar', async () => {
    const records = [
      rec({ start: '2026-12-01T09:00:00.000Z', durationSec: 60 }),
      rec({ start: '2026-12-01T10:00:00.000Z', durationSec: 60 }),
      rec({ start: '2026-12-01T11:00:00.000Z', durationSec: 60 }),
      rec({ start: '2026-12-02T09:00:00.000Z', counterpart: '05559998877', durationSec: 30 })
    ]
    const blob = await generateSimpleReportDocx({ ...base, records, criteria: DEFAULT_CRITERIA })
    const text = await docText(blob)

    expect(text).toContain('numarasıyla 3 arama kaydı bulunmakta olup SMS kaydı bulunmamaktadır')
  })

  it('numara satırını arama, SMS, süre, gece ve uzun sayılarıyla doldurur', async () => {
    const records = [
      rec({ start: '2026-12-01T20:00:00.000Z', durationSec: 60 }),
      rec({ start: '2026-12-02T06:00:00.000Z', durationSec: 150 }),
      rec({ start: '2026-12-02T20:30:00.000Z', type: 'SMS' })
    ]
    const blob = await generateSimpleReportDocx({ ...base, records, criteria: DEFAULT_CRITERIA })
    const [row] = await docTableRows(blob, '0555 111 22 33')

    expect(row).toEqual([
      '1',
      '0555 111 22 33',
      '2',
      '1',
      '0',
      '210',
      '1 / 1',
      '1',
      '01.12.2026',
      '02.12.2026'
    ])
  })

  it('bulgular tablosunu toplam kayıt, arama, SMS, veri, gece ve uzun sayılarıyla yazar', async () => {
    const records = [
      rec({ start: '2026-12-01T09:00:00.000Z', durationSec: 60 }),
      rec({ start: '2026-12-02T20:30:00.000Z', durationSec: 150 }),
      rec({ start: '2026-12-02T09:00:00.000Z', type: 'SMS' }),
      rec({ start: '2026-12-02T10:00:00.000Z', type: 'DATA' })
    ]
    const blob = await generateSimpleReportDocx({ ...base, records, criteria: DEFAULT_CRITERIA })
    const rows = await docRows(blob)
    const headerIndex = rows.findIndex((cells) => cells[1] === 'Toplam kayıt')
    const header = rows[headerIndex]
    const row = rows[headerIndex + 1]

    expect(header).toEqual(['#', 'Toplam kayıt', 'Arama', 'SMS', 'Veri', 'Diğer', 'Gece (Arama / SMS)', 'Uzun (> 100 sn)'])
    expect(row).toEqual(['1', '4', '2', '1', '1', '0', '1 / 0', '1'])
  })

  it('her dosya için ayrı bölüm ve ayrı ısı haritası üretir', async () => {
    const records = [
      rec({ counterpart: '05550000001', start: '2026-12-01T09:00:00.000Z', durationSec: 60, sourceFile: 'a.xlsx' }),
      rec({ counterpart: '05550000002', start: '2026-12-01T10:00:00.000Z', durationSec: 120, sourceFile: 'a.xlsx' }),
      rec({ counterpart: '05550000003', start: '2026-12-02T21:00:00.000Z', durationSec: 300, sourceFile: 'b.xlsx' }),
      rec({ counterpart: '05550000004', start: '2026-12-02T22:00:00.000Z', type: 'SMS', sourceFile: 'b.xlsx' })
    ]
    const png = Uint8Array.from(Buffer.from(PNG_1PX, 'base64'))
    const blob = await generateSimpleReportDocx({
      ...base,
      records,
      criteria: DEFAULT_CRITERIA,
      heatmapImages: [png, png]
    })
    const text = await docText(blob)
    const firstStart = text.indexOf('3.1 — 0500 000 00 01 — Türk Telekom')
    const secondStart = text.indexOf('Kaynak dosya: b.xlsx')
    expect(firstStart).toBeGreaterThan(-1)
    expect(secondStart).toBeGreaterThan(firstStart)
    expect(text).toContain('Kaynak dosya: a.xlsx')

    const firstSection = text.slice(firstStart, secondStart)
    for (const heading of ['Arama yoğunluğu (gün × saat)', 'En çok görüşülen numaralar']) {
      expect(firstSection).toContain(heading)
    }
    expect(text.slice(secondStart)).toContain('En çok görüşülen numaralar')

    const styles = await JSZip.loadAsync(await readArrayBuffer(blob))
    const stylesXml = (await styles.file('word/document.xml')?.async('string')) || ''
    expect(stylesXml).toMatch(/<w:color w:val="1F4E78"\/>[\s\S]{0,80}3\.1 — 0500 000 00 01/)
    expect(stylesXml).toMatch(/<w:pageBreakBefore\/>[^]{0,400}BULGULAR/)
    expect(stylesXml).toMatch(/<w:pageBreakBefore\/>[^]{0,400}3\.2 — /)
    expect(stylesXml).not.toMatch(/<w:pageBreakBefore\/>[^]{0,400}3\.1 — 0500/)
    expect(stylesXml).toMatch(/<w:pageBreakBefore\/>[^]{0,400}SONUÇ/)
    expect(stylesXml).not.toContain('w:fill="E8EEF6"')
    expect(stylesXml).toContain('<w:color w:val="666666"/>')

    const rows = await docRows(blob)
    const counts = rows.filter((cells) => cells[1] === 'Toplam kayıt').map((cells) => rows[rows.indexOf(cells) + 1])
    expect(counts).toEqual([
      ['1', '2', '2', '0', '0', '0', '0 / 0', '1'],
      ['1', '2', '1', '1', '0', '0', '1 / 1', '1']
    ])

    const zip = await JSZip.loadAsync(await readArrayBuffer(blob))
    const media = Object.keys(zip.files).filter((name) => name.startsWith('word/media/') && name.endsWith('.png'))
    expect(media).toHaveLength(2)
  })

  it('bulgular, ısı haritası, numaralar, gece ve süre sırasını korur', async () => {
    const records = [
      ...Array.from({ length: 5 }, (_, i) => [
        rec({ counterpart: `0555999000${i}`, start: '2026-12-01T09:00:00.000Z', durationSec: 30 }),
        rec({ counterpart: `0555999000${i}`, start: '2026-12-01T10:00:00.000Z', durationSec: 30 }),
        rec({ counterpart: `0555999000${i}`, start: '2026-12-01T11:00:00.000Z', durationSec: 30 })
      ]).flat(),
      rec({ counterpart: '05559990009', start: '2026-12-02T20:30:00.000Z', durationSec: 150 }),
      rec({ counterpart: '05559990009', start: '2026-12-02T21:30:00.000Z', durationSec: 60 })
    ]
    const blob = await generateSimpleReportDocx({
      ...base,
      records,
      criteria: DEFAULT_CRITERIA,
      heatmapImages: [Uint8Array.from(Buffer.from(PNG_1PX, 'base64'))]
    })
    const text = await docText(blob)
    const order = [
      'BULGULAR',
      'Arama yoğunluğu (gün × saat)',
      'En çok görüşülen numaralar',
      'Gece iletişimi (ilk 5 numara hariç)',
      'SONUÇ'
    ].map((heading) => text.indexOf(heading))

    expect(order.every((index) => index > -1)).toBe(true)
    expect([...order].sort((a, b) => a - b)).toEqual(order)

    const heatNote = text.indexOf('Hücre içindeki sayı o gün ve saatteki arama adedidir')
    const counterpartNote = text.indexOf('numara gösterilmiştir')
    const nightNote = text.indexOf('aralığındaki arama ve SMS toplamına göre')
    expect(heatNote).toBeGreaterThan(text.indexOf('Arama yoğunluğu (gün × saat)'))
    expect(text.indexOf('en yoğun saat')).toBeGreaterThan(text.indexOf('Arama yoğunluğu (gün × saat)'))
    expect(text.indexOf('en yoğun saat')).toBeLessThan(heatNote)
    expect(counterpartNote).toBeGreaterThan(text.indexOf('Toplam sn'))
    expect(nightNote).toBeGreaterThan(text.indexOf('Toplam sn'))
    expect([heatNote, counterpartNote, nightNote].sort((a, b) => a - b)).toEqual([
      heatNote,
      counterpartNote,
      nightNote
    ])

    const zip = await JSZip.loadAsync(await readArrayBuffer(blob))
    const xml = (await zip.file('word/document.xml')?.async('string')) || ''
    expect(xml).toMatch(/<\/w:tbl><w:p><w:pPr>[^]{0,400}En çok görüşülen/)
    expect(xml).toMatch(/<w:color w:val="666666"\/><w:sz w:val="16"\/><w:szCs w:val="16"\/><\/w:rPr><w:t xml:space="preserve">En çok görüşülen/)
    expect(xml).toContain('GÖREVLENDİRME KONUSU')
    expect(xml).toContain('İNCELEME MATERYALİ')
    const tableXml = xml.slice(xml.indexOf('<w:tbl>'), xml.indexOf('</w:tbl>'))
    expect(tableXml).not.toContain('666666')
    expect(tableXml).toContain('<w:color w:val="000000"/>')
  })

  it('gece görüşmelerini ilk 5 numara dışından verir', async () => {
    const fillers = Array.from({ length: 4 }, (_, i) => [
      rec({ counterpart: `0555000001${i}`, start: '2026-12-01T09:00:00.000Z', durationSec: 30 }),
      rec({ counterpart: `0555000001${i}`, start: '2026-12-01T10:00:00.000Z', durationSec: 30 })
    ]).flat()
    const records = [
      rec({ counterpart: '05550000000', start: '2026-12-01T09:00:00.000Z', durationSec: 30 }),
      rec({ counterpart: '05550000000', start: '2026-12-01T10:00:00.000Z', durationSec: 30 }),
      rec({ counterpart: '05550000000', start: '2026-12-01T11:00:00.000Z', durationSec: 30 }),
      ...fillers,
      rec({ counterpart: '05550000002', start: '2026-12-01T21:00:00.000Z', durationSec: 30 }),
      rec({ counterpart: '05550000002', start: '2026-12-01T22:00:00.000Z', durationSec: 30 }),
      rec({ counterpart: '05550000003', start: '2026-12-01T21:30:00.000Z', durationSec: 30 }),
      rec({ counterpart: '05550000004', start: '2026-12-01T12:00:00.000Z', durationSec: 30 })
    ]
    const blob = await generateSimpleReportDocx({ ...base, records, criteria: DEFAULT_CRITERIA })
    const text = await docText(blob)
    const start = text.indexOf('Gece iletişimi (ilk 5 numara hariç)')
    expect(start).toBeGreaterThan(-1)

    const night = text.slice(start, text.indexOf('SONUÇ'))
    expect(night.indexOf('0555 000 00 02')).toBeLessThan(night.indexOf('0555 000 00 03'))
    expect(night).not.toContain('0555 000 00 00')
    expect(night).not.toContain('0555 000 00 10')
    expect(night).not.toContain('0555 000 00 04')
    for (const header of ['Numara', 'Gece (Arama / SMS)', 'Gece toplam sn']) {
      expect(night).toContain(header)
    }
    expect(night).toContain('gece saatlerinde (22:00–07:00) toplam 1 farklı numara ile iletişim kurulduğu')
    expect(night).toContain('Ayrıntılar ekte yer almaktadır.')
    expect(night).not.toContain('İlk')

    const zip = await JSZip.loadAsync(await readArrayBuffer(blob))
    const xml = (await zip.file('word/document.xml')?.async('string')) || ''
    expect(xml).toMatch(/<w:color w:val="000000"\/><w:sz w:val="20"\/>[^]{0,160}Gece iletişimi \(ilk 5 numara hariç\)/)
    expect(xml).toMatch(/<w:color w:val="000000"\/><w:sz w:val="22"\/>[^]{0,160}SONUÇ/)
    expect(xml).toMatch(/<w:sz w:val="20"\/>[^]{0,160}En çok görüşülen numaralar/)
    expect(xml).not.toContain('<w:i/>')
  })



  it('gün ve saat bazında arama yoğunluğunu resim olarak ekler', async () => {
    const records = [
      rec({ start: '2026-11-30T07:00:00.000Z' }),
      rec({ start: '2026-11-30T07:30:00.000Z' }),
      rec({ start: '2026-12-01T09:00:00.000Z' })
    ]
    const blob = await generateSimpleReportDocx({
      ...base,
      records,
      criteria: DEFAULT_CRITERIA,
      heatmapImages: [Uint8Array.from(Buffer.from(PNG_1PX, 'base64'))]
    })
    const zip = await JSZip.loadAsync(await readArrayBuffer(blob))
    const xml = (await zip.file('word/document.xml')?.async('string')) || ''
    const text = xml.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ')

    expect(text).toContain('Arama yoğunluğu (gün × saat)')
    expect(text).toContain('toplam 3 arama')
    expect(xml).toContain('<w:drawing')
    expect(text).not.toMatch(/Gün 00 01 02/)
    expect(Object.keys(zip.files).some((name) => name.startsWith('word/media/'))).toBe(true)
  })

  it('resim verilmezse ısı haritası bölümü eklemez', async () => {
    const blob = await generateSimpleReportDocx({ ...base, records: [rec({ start: '2026-11-30T07:00:00.000Z' })], criteria: DEFAULT_CRITERIA })
    const text = await docText(blob)
    expect(text).not.toContain('Arama yoğunluğu (gün × saat)')
  })

  it('seçilen ölçütleri tabloya uygular', async () => {
    const records = [
      rec({ counterpart: '05551110001', start: '2026-12-01T20:00:00.000Z', durationSec: 60 }),
      rec({ counterpart: '05551110002', start: '2026-12-01T09:00:00.000Z', durationSec: 60 }),
      rec({ counterpart: '05551110003', start: '2026-12-01T09:00:00.000Z', durationSec: 60 })
    ]
    const blob = await generateSimpleReportDocx({
      ...base,
      records,
      criteria: { topCount: 2, nightStart: 0, nightEnd: 6, longCallSec: 30, dedupeDuplicates: true }
    })
    const text = await docText(blob)

    expect(text).toContain(
      'En çok görüşülen 2 numara gösterilmiştir; inceleme tercihi olarak en fazla ilk 2 numara alınmıştır. ' +
        'Sıralama önce arama adedine, arama adedi eşitse SMS adedine, o da eşitse toplam süreye göre yapılmıştır.'
    )
    expect(text).toContain('Gece: 00:00–06:00 arası arama / SMS adedi')
    const startIdx = text.indexOf('En çok görüşülen numaralar')
    const nextHeading = Math.min(
      ...[text.indexOf('Gece görüşmeleri (ilk 2 numara hariç)'), text.indexOf('SONUÇ')].filter(
        (index) => index > startIdx
      )
    )
    const firstSection = text.slice(startIdx, nextHeading)
    expect(firstSection).toContain('0555 111 00 01')
    expect(firstSection).toContain('0555 111 00 02')
    expect(firstSection).not.toContain('05551110003')
  })
})

describe('mükerrer kayıtlar', () => {
  const duplicatePair = [
    rec({ id: 'a', start: '2026-12-01T09:00:00.000Z', durationSec: 60, counterpart: '05551110001' }),
    rec({ id: 'b', start: '2026-12-01T09:00:00.000Z', durationSec: 60, counterpart: '05551110001' }),
    rec({ id: 'c', start: '2026-12-01T10:00:00.000Z', durationSec: 30, counterpart: '05551110002' })
  ]

  it('mükerrer bölümü açmaz, sayı farkını giriş cümlesinde yazar', async () => {
    const blob = await generateSimpleReportDocx({ ...base, records: duplicatePair, criteria: { ...DEFAULT_CRITERIA } })
    const text = await docText(blob)

    expect(text).not.toContain('Tarih/Saat Arayan Aranan Süre (sn) Adet')
    expect(text).toContain(
      'Bu bölümde yer alan toplam 3 kaydın 2 satırı, tüm alanları birebir aynı olan mükerrer kayıtlardır (1 grup).'
    )
    expect(text).toContain('Her gruptan bir satır bırakılmış, kalan 1 satır tekrar sayılmadan inceleme 2 kayıt üzerinden yapılmıştır.')
    expect(text).toContain('Kayıt (ham)')
    expect(text).toContain('Kayıt (tekrarsız)')
    const rows = await docRows(blob)
    const headerIndex = rows.findIndex((cells) => cells[1] === 'Kaynak / Dosya')
    expect(rows[headerIndex + 1].slice(4, 6)).toEqual(['3', '2'])
    expect(text).toContain('Ham kayıt sayısı 3, tekrarsız kayıt sayısı 2;')
    expect(text).toContain('Dosyada 1 satır fazladır; bu satırlar tek kayıt sayılmış, sayımlar tekrarsız kayıtlar üzerinden yapılmıştır.')
    expect(text).toContain('raporun eki olan EK-2 Mükerrer Kayıtlar Listesi’nde gösterilmiştir')
    expect(text).toContain('aynı olayın iki kez kaydı mı, yoksa iki ayrı kayıt mı olduğu dosya içeriğinden')
    expect(text).toContain('SONUÇ')
  })

  it('sonuç bölümünde mükerrerleri ve eki yazar', async () => {
    const text = await docText(
      await generateSimpleReportDocx({ ...base, records: duplicatePair, criteria: { ...DEFAULT_CRITERIA } })
    )

    expect(text).toContain(
      'Dosyada tüm alanları birebir aynı olan satırlar mükerrer kayıt olarak tespit edilmiş; her gruptan bir ' +
        'satır bırakılarak inceleme tekrarsız kayıtlar üzerinden yapılmıştır.'
    )
    expect(text).not.toContain('satır tekrar sayılmış')
    expect(text).toContain('Mükerrer satırların tamamı, raporun eki olan EK-2 Mükerrer Kayıtlar Listesi’nde gösterilmiştir.')
    expect(text).toContain('Mükerrer Kayıtlar Listesi')
    expect(text).toContain('EK-1: Ayrıntılı Görüşme Listesi')
    expect(text).toContain('EK-2: Mükerrer Kayıtlar Listesi')
  })

  it('aynı SHA-256 özetli dosyaları uyarır ve dosyalar arası tekilleştirme yapmaz', async () => {
    const evidence: EvidenceMeta[] = [
      { id: 'e1', name: 'a.xlsx', size: 1, sha256: 'abc', importedAt: '', kind: 'xlsx' },
      { id: 'e2', name: 'b.xlsx', size: 1, sha256: 'abc', importedAt: '', kind: 'xlsx' }
    ]
    const text = await docText(
      await generateSimpleReportDocx({
        ...base,
        evidence,
        records: [
          rec({ id: 'a1', start: '2026-12-01T09:00:00.000Z', sourceFile: 'a.xlsx', evidenceId: 'e1' }),
          rec({ id: 'a2', start: '2026-12-01T09:00:00.000Z', sourceFile: 'a.xlsx', evidenceId: 'e1' }),
          rec({ id: 'b1', start: '2026-12-01T09:00:00.000Z', sourceFile: 'b.xlsx', evidenceId: 'e2' }),
          rec({ id: 'b2', start: '2026-12-01T09:00:00.000Z', sourceFile: 'b.xlsx', evidenceId: 'e2' })
        ],
        criteria: { ...DEFAULT_CRITERIA }
      })
    )

    expect(text).toContain('Aynı SHA-256 özetine sahip dosyalar: a.xlsx ile b.xlsx.')
    expect(text).toContain('dosyalar arasında tekilleştirme yapılmamıştır')
    expect(text).toContain('Dosyalarda toplam 2 satır fazladır')
  })

  it('bildirilen tarih aralığı okunan aralıktan farklıysa ikisini de yazar', async () => {
    const text = await docText(
      await generateSimpleReportDocx({
        ...base,
        evidence: [
          {
            id: 'e1',
            name: 'a.xlsx',
            size: 1,
            sha256: 'abc',
            importedAt: '',
            kind: 'xlsx',
            declaredRange: { start: '2026-11-01 00:00:00', end: '2026-11-30 23:59:59', hasTime: true }
          }
        ],
        records: [rec({ start: '2026-12-01T09:00:00.000Z', sourceFile: 'a.xlsx', evidenceId: 'e1' })],
        criteria: { ...DEFAULT_CRITERIA }
      })
    )

    expect(text).toContain('Dosyada bildirilen tarih aralığı 01.11.2026 00:00:00 – 30.11.2026 23:59:59 olarak tespit edilmiştir.')
    expect(text).toContain('Okunan kayıtların tarihi 01.12.2026 12:00:00 olarak tespit edilmiştir.')
  })

  it('bildirilen aralık farklıysa aynı gün içindeki okunan saat aralığını yazar', async () => {
    const text = await docText(
      await generateSimpleReportDocx({
        ...base,
        evidence: [
          {
            id: 'e1',
            name: 'a.xlsx',
            size: 1,
            sha256: 'abc',
            importedAt: '',
            kind: 'xlsx',
            declaredRange: { start: '2026-11-01', end: '2026-11-30', hasTime: false }
          }
        ],
        records: [
          rec({ id: 'a1', start: '2026-12-01T09:00:00.000Z', sourceFile: 'a.xlsx', evidenceId: 'e1' }),
          rec({ id: 'a2', start: '2026-12-01T11:00:00.000Z', sourceFile: 'a.xlsx', evidenceId: 'e1' })
        ],
        criteria: { ...DEFAULT_CRITERIA }
      })
    )

    expect(text).toContain('Okunan kayıtlar 01.12.2026 tarihinde 12:00:00–14:00:00 aralığındadır.')
  })

  it('grup satırı, tekrar sayılan satır ve incelenen kayıt sayılarını ayrı ayrı yazar', async () => {
    const pairs = Array.from({ length: 82 }, (_, index) => {
      const start = `2026-12-01T${String(8 + Math.floor(index / 60)).padStart(2, '0')}:${String(index % 60).padStart(2, '0')}:00.000Z`
      const counterpart = `0555900${String(index).padStart(4, '0')}`
      return [
        rec({ id: `p${index}a`, start, durationSec: 30, counterpart }),
        rec({ id: `p${index}b`, start, durationSec: 30, counterpart })
      ]
    }).flat()
    const singles = Array.from({ length: 1752 }, (_, index) =>
      rec({
        id: `s${index}`,
        start: `2026-12-02T${String(Math.floor(index / 60) % 24).padStart(2, '0')}:${String(index % 60).padStart(2, '0')}:00.000Z`,
        durationSec: 10,
        counterpart: `0555800${String(index).padStart(4, '0')}`
      })
    )

    const text = await docText(
      await generateSimpleReportDocx({ ...base, records: [...pairs, ...singles], criteria: { ...DEFAULT_CRITERIA } })
    )

    expect(text).toContain(
      'Bu bölümde yer alan toplam 1.916 kaydın 164 satırı, tüm alanları birebir aynı olan mükerrer kayıtlardır (82 grup).'
    )
    expect(text).toContain('Her gruptan bir satır bırakılmış, kalan 82 satır tekrar sayılmadan inceleme 1.834 kayıt')
  })

  it('mükerrer yoksa ek satırını yazmaz', async () => {
    const text = await docText(
      await generateSimpleReportDocx({
        ...base,
        records: [rec({ id: 'x', start: '2026-12-01T09:00:00.000Z', durationSec: 30 })],
        criteria: { ...DEFAULT_CRITERIA }
      })
    )

    expect(text).not.toContain('Mükerrer Kayıtlar Listesi')
    expect(text).toContain('EK-1: Ayrıntılı Görüşme Listesi')
  })

  it('tek sayma kapalıyken tüm satırları sayar', async () => {
    const blob = await generateSimpleReportDocx({
      ...base,
      records: duplicatePair,
      criteria: { ...DEFAULT_CRITERIA, dedupeDuplicates: false }
    })
    const text = await docText(blob)
    expect(text).toContain('Bu bölümde, tüm alanları birebir aynı olan 2 satır (1 grup) bulunmaktadır.')
    expect(text).toContain('Sayımlar dosyadaki tüm satırlar (3 kayıt) üzerinden yapılmıştır.')
    expect(text).not.toContain('Tarih/Saat Arayan Aranan Süre (sn) Adet')
  })
})

describe('özet tablosu altı', () => {
  const records = [
    rec({ id: '1', start: '2026-12-01T20:30:00.000Z', durationSec: 200 }),
    rec({ id: '2', start: '2026-12-01T21:00:00.000Z', durationSec: 150 }),
    rec({ id: '3', start: '2026-12-01T09:00:00.000Z', durationSec: 30 }),
    rec({ id: '4', start: '2026-12-01T10:00:00.000Z', durationSec: 10 }),
    rec({ id: '5', start: '2026-12-01T11:00:00.000Z', durationSec: 5 }),
    rec({ id: '6', start: '2026-12-01T12:00:00.000Z', type: 'SMS' }),
    rec({ id: '7', start: '2026-12-01T13:00:00.000Z', type: 'SMS' })
  ]

  it('lejantta eşiği saniye olarak yazar', async () => {
    const blob = await generateSimpleReportDocx({ ...base, records, criteria: DEFAULT_CRITERIA })
    const text = await docText(blob)
    expect(text).toContain('Gece: 22:00–07:00 arası arama / SMS adedi')
    expect(text).toContain('Gece (Arama / SMS)')
    expect(text).toContain('Uzun: süre > 100 sn (yalnızca aramalar)')
    expect(text).not.toContain('1 dk 40 sn')
    expect(text).not.toContain('İnceleme aralığı')
  })

  it('sayıları cümle içinde, ek uyumuyla yazar', async () => {
    const blob = await generateSimpleReportDocx({ ...base, records, criteria: DEFAULT_CRITERIA })
    const text = await docText(blob)
    expect(text).toContain(
      '0500 000 00 01 numaralı hat üzerinden toplam 5 arama kaydı bulunduğu, ' +
      "bu aramaların 2'sinin 100 saniyeyi aştığı ve 2'sinin gece saatlerinde (22:00–07:00) yapıldığı; " +
      'ayrıca aynı hat üzerinden 2 adet SMS kaydı bulunduğu tespit edilmiştir.'
    )
  })

  it('veri ve diğer kayıtları da cümle içinde sayar', async () => {
    const blob = await generateSimpleReportDocx({
      ...base,
      records: [
        rec({ id: 'd', start: '2026-12-01T09:00:00.000Z', type: 'DATA', counterpart: '' }),
        rec({ id: 'o', start: '2026-12-01T10:00:00.000Z', type: 'OTHER', counterpart: '' })
      ],
      criteria: DEFAULT_CRITERIA
    })
    const text = await docText(blob)

    expect(text).toContain(
      '0500 000 00 01 numaralı hat üzerinden 1 veri kaydı ve 1 sınıflandırılamayan kayıt bulunduğu tespit edilmiştir.'
    )
    expect(text).toContain('İnceleme 1 hattı kapsamaktadır.')
    expect(text).toContain('Numara dökümüne girmeyen veri ve diğer kayıtlara ait dökümler.')
    expect(text).not.toContain('En çok görüşülen numaralar')
  })

  it('aynı gün ve tek kayıt için tarih aralığını sade yazar', async () => {
    const sameDay = await generateSimpleReportDocx({
      ...base,
      records: [
        rec({ id: 'a', start: '2026-12-01T09:00:00.000Z', durationSec: 30 }),
        rec({ id: 'b', start: '2026-12-01T10:00:00.000Z', durationSec: 30 })
      ],
      criteria: DEFAULT_CRITERIA
    })
    expect(await docText(sameDay)).toContain('Kayıtlar 01.12.2026 tarihinde 12:00:00–13:00:00 aralığındadır.')

    const single = await generateSimpleReportDocx({
      ...base,
      records: [rec({ id: 'c', start: '2026-12-01T09:00:00.000Z', durationSec: 30 })],
      criteria: DEFAULT_CRITERIA
    })
    expect(await docText(single)).toContain('Kayıt tarihi 01.12.2026 12:00:00 olarak tespit edilmiştir.')
  })

  it('dosyanın bildirdiği tarih aralığını kayıtların ilk/son tarihinden ayrı yazar', async () => {
    const blob = await generateSimpleReportDocx({
      ...base,
      records: [rec({ id: 'a', start: '2026-12-01T09:00:00.000Z', sourceFile: 'a.xlsx' })],
      evidence: [
        {
          id: 'e1',
          name: 'a.xlsx',
          size: 10,
          sha256: 'abc',
          importedAt: '2026-12-01T09:00:00.000Z',
          kind: 'XLSX',
          declaredRange: { start: '17/09/2023', end: '17/09/2025', hasTime: false }
        }
      ],
      criteria: DEFAULT_CRITERIA
    })
    const text = await docText(blob)

    expect(text).toContain('Dosyada bildirilen tarih aralığı 17.09.2023 – 17.09.2025 olarak tespit edilmiştir.')
    expect(text).not.toContain('Kayıtların tarih aralığı 01.12.2026')
  })

  it('farklı dosyaların bildirdiği tarih aralıklarını aynı kabul etmez', async () => {
    const blob = await generateSimpleReportDocx({
      ...base,
      records: [
        rec({ id: 'a', start: '2026-12-01T09:00:00.000Z', sourceFile: 'a.xlsx' }),
        rec({ id: 'b', start: '2026-12-02T09:00:00.000Z', sourceFile: 'b.xlsx' })
      ],
      evidence: [
        {
          id: 'e1',
          name: 'a.xlsx',
          size: 10,
          sha256: 'abc',
          importedAt: '2026-12-01T09:00:00.000Z',
          kind: 'XLSX',
          declaredRange: { start: '17/09/2023', end: '17/09/2025', hasTime: false }
        },
        {
          id: 'e2',
          name: 'b.xlsx',
          size: 10,
          sha256: 'def',
          importedAt: '2026-12-02T09:00:00.000Z',
          kind: 'XLSX',
          declaredRange: { start: '01/12/2026', end: '02/12/2026', hasTime: false }
        }
      ],
      criteria: DEFAULT_CRITERIA
    })
    const text = await docText(blob)

    expect(text).toContain(
      'Dosyalarda bildirilen tarih aralıkları farklı veya eksiktir; her dosyanın bildirdiği aralık kendi bölümünde gösterilmiştir.'
    )
    expect(text).toContain('Dosyada bildirilen tarih aralığı 17.09.2023 – 17.09.2025 olarak tespit edilmiştir.')
    expect(text).toContain('Dosyada bildirilen tarih aralığı 01.12.2026 – 02.12.2026 olarak tespit edilmiştir.')
  })

  it('yön dağılımını yazmaz, hat ve numara sayısını yazar', async () => {
    const blob = await generateSimpleReportDocx({
      ...base,
      records: [
        rec({ id: 'x', start: '2026-12-01T09:00:00.000Z', durationSec: 30 }),
        rec({ id: 'y', start: '2026-12-01T10:00:00.000Z', durationSec: 30, direction: 'UNKNOWN' })
      ],
      criteria: DEFAULT_CRITERIA
    })
    const text = await docText(blob)
    expect(text).not.toContain('Giden')
    expect(text).not.toContain('yönü belirlenemeyen')
    expect(text).toContain('İnceleme 1 hat ve 1 farklı numarayı kapsamaktadır.')
  })

  it('özet paragrafını iki yana yaslar ve ilk satır girintisi verir', async () => {
    const blob = await generateSimpleReportDocx({
      ...base,
      records: [rec({ id: 'a', start: '2026-12-01T09:00:00.000Z', durationSec: 30 })],
      criteria: DEFAULT_CRITERIA
    })
    const zip = await JSZip.loadAsync(await readArrayBuffer(blob))
    const xml = (await zip.file('word/document.xml')?.async('string')) || ''
    expect(xml).toMatch(/<w:jc w:val="both"\/>[^]{0,400}numaralı hat üzerinden/)
    expect(xml).toMatch(/<w:ind w:firstLine="709"\/>/)
  })

  it('SMS yoksa cümleye SMS eklemez', async () => {
    const blob = await generateSimpleReportDocx({
      ...base,
      records: [rec({ id: 'a', start: '2026-12-01T09:00:00.000Z', durationSec: 30 })],
      criteria: DEFAULT_CRITERIA
    })
    const text = await docText(blob)
    expect(text).toContain('toplam 1 arama kaydı bulunduğu tespit edilmiştir.')
    expect(text).not.toContain('adet SMS')
  })
})

describe('ısı haritası yorumu', () => {
  it('yoğun saati, günü ve gece oranını sayılardan yazar', async () => {
    const records = [
      ...Array.from({ length: 6 }, (_, i) =>
        rec({ id: `p${i}`, start: '2026-12-01T17:00:00.000Z', durationSec: 30 + i, counterpart: `0555111000${i}` })
      ),
      ...Array.from({ length: 2 }, (_, i) =>
        rec({ id: `g${i}`, start: '2026-12-01T06:00:00.000Z', durationSec: 20 + i, counterpart: `0555222000${i}` })
      ),
      rec({ id: 'n', start: '2026-12-01T20:30:00.000Z', durationSec: 30 })
    ]
    const blob = await generateSimpleReportDocx({
      ...base,
      records,
      criteria: DEFAULT_CRITERIA,
      heatmapImages: [Uint8Array.from(Buffer.from(PNG_1PX, 'base64'))]
    })
    const text = await docText(blob)
    expect(text).toContain(
      '0500 000 00 01 numaralı hat üzerinden gerçekleşen aramalar günün belirli saatlerinde toplanmıştır; ' +
      'en yoğun saat 20:00–21:00 aralığıdır (6 arama)'
    )
    expect(text).toContain('Tüm aramalar 20:00, 09:00, 23:00 saatlerinde toplanmıştır.')
    expect(text).toContain('En çok arama Salı günü (9 arama), en yoğun tek hücre Salı 20:00–21:00 aralığıdır (6 arama).')
    expect(text).toContain("Gece saatlerine (22:00–07:00) düşen aramalar toplamın %11'ini oluşturmaktadır.")
    expect(text).toContain('Hücre içindeki sayı o gün ve saatteki arama adedidir; koyu renk yoğunluğu gösterir.')
  })
})

describe('hat ifadesi', () => {
  it('birden çok hattı numaralarıyla yazar', async () => {
    const blob = await generateSimpleReportDocx({
      ...base,
      records: [
        rec({ id: 'a', msisdn: '05000000001', counterpart: '05551112233', start: '2026-12-01T09:00:00.000Z' }),
        rec({ id: 'b', msisdn: '05000000002', counterpart: '05551114455', start: '2026-12-01T10:00:00.000Z' }),
        rec({ id: 'c', msisdn: '05000000003', counterpart: '05551116677', start: '2026-12-01T11:00:00.000Z' })
      ],
      criteria: DEFAULT_CRITERIA
    })
    const text = await docText(blob)
    expect(text).toContain('1 — 0500 000 00 01 — Türk Telekom')
    expect(text).toContain('2 — 0500 000 00 02 — Türk Telekom')
    expect(text).toContain('3 — 0500 000 00 03 — Türk Telekom')
    expect(text).toContain(
      '0500 000 00 01 (Türk Telekom), 0500 000 00 02 (Türk Telekom) ve 0500 000 00 03 (Türk Telekom) ' +
        'numaralı hatlara ait toplam 3 kayıt'
    )
    expect(text).not.toContain('3 hat üzerinden')
    expect(text).not.toContain('Dosyadaki aramalar')
  })
})
