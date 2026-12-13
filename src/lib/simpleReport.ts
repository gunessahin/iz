import {
  AlignmentType,
  BorderStyle,
  Document,
  HeadingLevel,
  HeightRule,
  ImageRun,
  Packer,
  Paragraph,
  Table,
  TableCell,
  TableLayoutType,
  TableRow,
  TextRun,
  VerticalAlign,
  WidthType
} from 'docx'
import type { CaseInfo, EvidenceMeta, ExpertProfile, CommunicationRecord } from '../types'
import { summarize, type Summary } from './analyze'
import {
  NIGHT_EXCLUDE_TOP,
  NIGHT_TOP_COUNT,
  bulguCounts,
  fmtHour,
  topCounterpartRows,
  topNightRows,
  type CounterpartRow,
  type ReportCriteria
} from './criteria'
import { groupBySourceFile, groupLine } from './group'
import { formatMsisdn, operatorOf } from './operator'
import { dedupeRecords, duplicateGroups } from './importCheck'
import { HEATMAP_HEIGHT, HEATMAP_WIDTH, buildHeatmap } from './heatmap'
import { fmtDate, fmtDateTime, fmtDuration, fmtNumber, possessiveSuffix } from './util'


function joinWithVe(items: string[]): string {
  if (items.length <= 1) return items[0] || ''
  return `${items.slice(0, -1).join(', ')} ve ${items[items.length - 1]}`
}

/** Tablonun altındaki, sayıları cümle içinde açıklayan paragraf. */
function summaryParagraph(
  counts: ReturnType<typeof bulguCounts>,
  summary: Summary,
  criteria: ReportCriteria
): string {
  const hat = summary.uniqueHats === 1 ? summary.byMsisdn[0]?.msisdn || '' : ''
  const hatPhrase = hat
    ? `${formatMsisdn(hat)} numaralı hat`
    : summary.uniqueHats > 1
      ? `${fmtNumber(summary.uniqueHats)} ayrı hat`
      : ''
  const night = `${fmtHour(criteria.nightStart)}–${fmtHour(criteria.nightEnd)}`

  const main: string[] = []
  if (counts.voice > 0) {
    main.push(`toplam ${fmtNumber(counts.voice)} arama kaydı bulunduğu`)
    if (counts.long > 0) {
      main.push(
        `bu aramaların ${fmtNumber(counts.long)}${possessiveSuffix(counts.long)} ` +
        `${fmtNumber(criteria.longCallSec)} saniyeyi aştığı`
      )
    }
    if (counts.nightVoice > 0) {
      main.push(`${fmtNumber(counts.nightVoice)}${possessiveSuffix(counts.nightVoice)} gece saatlerinde (${night}) yapıldığı`)
    }
  }

  const sms: string[] = []
  if (counts.sms > 0) {
    sms.push(`${fmtNumber(counts.sms)} adet SMS kaydı bulunduğu`)
    if (counts.nightSms > 0) {
      sms.push(`bunların ${fmtNumber(counts.nightSms)}${possessiveSuffix(counts.nightSms)} gece saatlerinde olduğu`)
    }
  }
  const smsPrefix = main.length ? (summary.uniqueHats > 1 ? 'ayrıca aynı hatlar üzerinden ' : 'ayrıca aynı hat üzerinden ') : ''
  const body = [main.length ? joinWithVe(main) : '', sms.length ? smsPrefix + joinWithVe(sms) : ''].filter(Boolean).join('; ')
  if (!body) return ''

  const undirected = Math.max(0, summary.total - summary.mo - summary.mt)
  const direction = [`Giden ${fmtNumber(summary.mo)}`, `gelen ${fmtNumber(summary.mt)}`]
  if (undirected > 0) direction.push(`yönü belirlenemeyen ${fmtNumber(undirected)}`)
  const second =
    `${direction.join(', ')} kayıt bulunmaktadır; inceleme ${fmtNumber(summary.uniqueHats)} hat ve ` +
    `${fmtNumber(summary.uniqueCounterparts)} farklı karşı taraf numarasını kapsamaktadır.`

  return `${hatPhrase ? `${hatPhrase} üzerinden ` : 'İncelenen kayıtlarda '}${body} görülmektedir. ${second}`
}

export interface SimpleReportInput {
  profile: ExpertProfile
  caseInfo: CaseInfo
  records: CommunicationRecord[]
  evidence: EvidenceMeta[]
  timezone: 'UTC' | 'UTC+3'
  criteria: ReportCriteria
  heatmapImages?: Array<Uint8Array | undefined>
}

export function caseDate(value: string): string {
  if (!value) return '—'
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    const [year, month, day] = value.split('-')
    return `${day}.${month}.${year}`
  }
  const parsed = new Date(value)
  return Number.isNaN(parsed.getTime()) ? value : fmtDate(parsed.toISOString(), 'Europe/Istanbul')
}

function h(text: string, breakPage = false): Paragraph {
  return new Paragraph({
    heading: HeadingLevel.HEADING_1,
    pageBreakBefore: breakPage,
    spacing: { before: 240, after: 100 },
    children: [new TextRun({ text: text.toLocaleUpperCase('tr'), bold: true, size: 22, color: '000000' })]
  })
}

export const BODY_SIZE = 22
export const NOTE_SIZE = 16
export const HEAD_FILL = '1F4E78'
export const HEAD_BG = 'DEEBF7'
export const TEXT_COLOR = '666666'
export const TABLE_SIZE = 18
export const BORDER_COLOR = 'BFC8D2'

function p(text: string, opts: { bold?: boolean; italic?: boolean } = {}): Paragraph {
  return new Paragraph({
    alignment: AlignmentType.BOTH,
    spacing: { after: 100, line: 276 },
    children: [
      new TextRun({
        text,
        bold: opts.bold,
        size: opts.italic ? NOTE_SIZE : BODY_SIZE,
        color: TEXT_COLOR
      })
    ]
  })
}

function note(text: string): Paragraph {
  return new Paragraph({
    alignment: AlignmentType.BOTH,
    spacing: { before: 80, after: 120, line: 276 },
    children: [new TextRun({ text, size: NOTE_SIZE, color: TEXT_COLOR })]
  })
}

function bullet(text: string): Paragraph {
  return new Paragraph({
    text,
    bullet: { level: 0 },
    alignment: AlignmentType.BOTH,
    spacing: { after: 50, line: 276 }
  })
}

export function cell(
  text: string,
  opts: {
    bold?: boolean
    width?: number
    shade?: string
    size?: number
    pad?: number
    color?: string
    align?: (typeof AlignmentType)[keyof typeof AlignmentType]
  } = {}
): TableCell {
  return new TableCell({
    width: opts.width ? { size: opts.width, type: WidthType.DXA } : undefined,
    shading: opts.shade ? { fill: opts.shade } : undefined,
    verticalAlign: VerticalAlign.CENTER,
    margins: { top: opts.pad ?? 60, bottom: opts.pad ?? 60, left: 80, right: 80 },
    children: [
      new Paragraph({
        alignment: opts.align ?? AlignmentType.LEFT,
        children: [
          new TextRun({ text, bold: opts.bold, size: opts.size ?? TABLE_SIZE, color: opts.color ?? '000000' })
        ]
      })
    ]
  })
}

export const PAGE_TEXT_WIDTH = 10206
const MARGIN_X = 850
const MARGIN_Y = 900

export const CELL_PADDING = 160

export function textTwips(text: string, size = TABLE_SIZE / 2): number {
  let em = 0
  for (const char of text) {
    if (/[0-9]/.test(char)) em += 0.5
    else if (char === ' ') em += 0.25
    else if (/[.,;:'’!|]/.test(char)) em += 0.26
    else if (char === '—' || char === '·') em += 0.35
    else if (/[A-ZÇĞİÖŞÜ]/.test(char)) em += 0.68
    else em += 0.49
  }
  return Math.ceil(em * size * 20)
}

export function fitColumns(head: string[], body: string[][], flex?: number, width = PAGE_TEXT_WIDTH): number[] {
  const needed = head.map(
    (header, column) =>
      Math.max(textTwips(header), ...body.map((row) => textTwips(row[column] || '')), 240) + CELL_PADDING
  )

  if (flex === undefined) {
    const total = needed.reduce((sum, value) => sum + value, 0)
    const widths =
      total <= width
        ? needed.map((value) => value + Math.round(((width - total) * value) / total))
        : needed.map((value) => Math.max(320, Math.round((value * width) / total)))
    widths[widths.length - 1] += width - widths.reduce((sum, value) => sum + value, 0)
    return widths
  }

  const others = needed.filter((_, column) => column !== flex)
  const othersTotal = others.reduce((sum, value) => sum + value, 0)
  const budget = width - 1000
  const widths = needed.map(() => 0)
  needed.forEach((value, column) => {
    if (column === flex) return
    widths[column] =
      othersTotal > budget ? Math.max(320, Math.round((value * budget) / othersTotal)) : Math.round(value * 1.2)
  })
  widths[flex] = width - widths.reduce((sum, value) => sum + value, 0)
  return widths
}

function table(
  headers: string[],
  rows: string[][],
  opts: {
    header?: boolean
    labelBold?: boolean
    pad?: number
    numbered?: boolean
    flex?: number
    widths?: number[]
    color?: string
  } = {}
): Table {
  const withHeader = opts.header !== false
  const height = { value: opts.pad ? 520 : 420, rule: HeightRule.ATLEAST }
  const pad = opts.pad
  const head = opts.numbered ? ['#', ...headers] : headers
  const body = opts.numbered ? rows.map((row, index) => [String(index + 1), ...row]) : rows
  const border = { style: BorderStyle.SINGLE, size: 2, color: BORDER_COLOR }
  const columnWidths = opts.widths
    ? opts.widths.map((percent) => Math.round((percent / 100) * PAGE_TEXT_WIDTH))
    : fitColumns(head, body, opts.flex)
  const color = opts.color ?? '000000'

  return new Table({
    layout: TableLayoutType.FIXED,
    width: { size: PAGE_TEXT_WIDTH, type: WidthType.DXA },
    columnWidths,
    borders: {
      top: border,
      bottom: border,
      left: border,
      right: border,
      insideHorizontal: border,
      insideVertical: border
    },
    rows: [
      ...(withHeader
        ? [
            new TableRow({
              tableHeader: true,
              height,
              children: head.map((header, index) =>
                cell(header, {
                  bold: true,
                  size: TABLE_SIZE,
                  pad,
                  width: columnWidths[index],
                  color
                })
              )
            })
          ]
        : []),
      ...body.map(
        (row) =>
          new TableRow({
            height,
            children: row.map((value, index) =>
              cell(value, {
                width: columnWidths[index],
                size: TABLE_SIZE,
                pad,
                color,
                bold: opts.labelBold && index === 0
              })
            )
          })
      )
    ]
  })
}

export async function generateSimpleReportDocx(input: SimpleReportInput): Promise<Blob> {
  const { profile, caseInfo, records, evidence, timezone, criteria, heatmapImages } = input
  const tz = timezone === 'UTC+3' ? 'Europe/Istanbul' : 'UTC'
  const duplicates = duplicateGroups(records)
  const extraDuplicates = duplicates.reduce((sum, group) => sum + group.count - 1, 0)
  const analysis = criteria.dedupeDuplicates && duplicates.length ? dedupeRecords(records) : records
  const showDuplicates = criteria.listDuplicates && duplicates.length > 0
  const summary = summarize(analysis)
  const groups = groupBySourceFile(analysis)
  const singleLine = groups.length === 1 ? groupLine(groups[0]) : ''
  const lineLabel = singleLine && singleLine !== '—' ? singleLine : ''
  const first = summary.first ? fmtDateTime(summary.first, tz) : '—'
  const last = summary.last ? fmtDateTime(summary.last, tz) : '—'

  const reportDate = caseDate(caseInfo.reportDate || new Date().toISOString())

  const fileRows = groups.map((group) => {
    const counts = new Map<string, number>()
    for (const record of group.records) {
      if (record.msisdn) counts.set(record.msisdn, (counts.get(record.msisdn) || 0) + 1)
    }
    const [main] = [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    const fileSummary = summarize(group.records)
    const number = main ? `${formatMsisdn(main[0])}${counts.size > 1 ? ` (+${counts.size - 1} hat)` : ''}` : '—'
    return [
      group.name,
      number,
      main ? operatorOf(main[0]) : '—',
      fmtNumber(group.records.length),
      fileSummary.first ? fmtDate(fileSummary.first, tz) : '—',
      fileSummary.last ? fmtDate(fileSummary.last, tz) : '—'
    ]
  })
  for (const item of evidence) {
    if (!groups.some((group) => group.name === item.name)) fileRows.push([item.name, '—', '—', '0', '—', '—'])
  }

  const children: Array<Paragraph | Table> = [
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { after: 40 },
      children: [
        new TextRun({ text: (caseInfo.court || '—').toLocaleUpperCase('tr'), bold: true, size: 26, color: '000000' })
      ]
    }),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { after: 220 },
      children: [new TextRun({ text: 'BİLİRKİŞİ RAPORU', bold: true, size: 24, color: '000000' })]
    }),
    table(
      [],
      [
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
      ].map((label, index) => [label, [
        caseInfo.fileNo || '—',
        caseInfo.plaintiff || '—',
        caseInfo.plaintiffRep || '—',
        caseInfo.defendant || '—',
        caseInfo.defendantRep || '—',
        caseDate(caseInfo.caseDate),
        caseInfo.caseSubject || '—',
        caseDate(caseInfo.assignmentDate),
        caseInfo.deadline || '—',
        reportDate
      ][index]]),
      { header: false, labelBold: true, widths: [30, 70], color: '000000' }
    ),
    h('1. Görevlendirme Konusu'),
    p(caseInfo.assignmentSubject || 'Dosya kapsamında sunulan iletişim kayıtlarının teknik incelemesi.'),
    h('2. İnceleme Materyali')
  ]

  if (caseInfo.material) children.push(p(caseInfo.material))
  children.push(
    p(
      `İnceleme, dosyada yer alan ${fmtNumber(fileRows.length)} dosya ve toplam ${fmtNumber(summary.total)} kayıt üzerinden yapılmıştır. ` +
      `Kayıtların tarih aralığı ${first} – ${last} olarak tespit edilmiştir.`
    ),
    table(
      ['Kaynak / Dosya', 'Telefon', 'Operatör', 'Kayıt', 'İlk', 'Son'],
      fileRows,
      { pad: 90, numbered: true, flex: 1 }
    )
  )
  if (evidence.length) {
    children.push(
      new Paragraph({
        spacing: { before: 60 },
        children: [
          new TextRun({
            text: `SHA-256: ${evidence.map((item) => `${item.name} ${item.sha256}`).join(' · ')}`,
            size: NOTE_SIZE
          })
        ]
      })
    )
  }

  const multiFile = groups.length > 1

  children.push(
    h('3. Bulgular', multiFile),
    p(
      'Kayıtlar tarih/saat, yön, tür ve süre alanlarına göre düzenlenmiştir. ' +
      'İnceleme yalnızca dosyadaki kayıtlara dayanır; konuşma veya mesaj içeriği incelenmemiştir.',
      { italic: true }
    )
  )

  const counterpartTable = (rows: CounterpartRow[]) =>
    table(
      ['Numara', 'Arama', 'SMS', 'Toplam sn', 'Gece (arama / SMS)', 'Uzun', 'İlk', 'Son'],
      rows.map((item) => [
        item.number,
        fmtNumber(item.callCount),
        fmtNumber(item.smsCount),
        fmtNumber(item.totalDuration),
        `${fmtNumber(item.nightCallCount)} / ${fmtNumber(item.nightSmsCount)}`,
        fmtNumber(item.longCount),
        fmtDate(item.first, tz),
        fmtDate(item.last, tz)
      ]),
      { numbered: true }
    )

  const nightTable = (rows: CounterpartRow[]) =>
    table(
      ['Numara', 'Arama', 'SMS', 'Toplam sn'],
      rows.map((item) => [
        item.number,
        fmtNumber(item.callCount),
        fmtNumber(item.smsCount),
        fmtNumber(item.totalDuration)
      ]),
      { numbered: true }
    )

  const fileBlocks = (fileRecords: CommunicationRecord[], heatmapImage?: Uint8Array): Array<Paragraph | Table> => {
    const blocks: Array<Paragraph | Table> = []
    const fileSummary = summarize(fileRecords)
    const fileFirst = fileSummary.first ? fmtDateTime(fileSummary.first, tz) : '—'
    const fileLast = fileSummary.last ? fmtDateTime(fileSummary.last, tz) : '—'
    const counts = bulguCounts(fileRecords, criteria, tz)

    blocks.push(
      table(
        ['Toplam kayıt', 'Arama', 'SMS', 'Veri', 'Gece (arama / SMS)', `Uzun (> ${fmtNumber(criteria.longCallSec)} sn)`],
        [[
          fmtNumber(counts.total),
          fmtNumber(counts.voice),
          fmtNumber(counts.sms),
          fmtNumber(counts.data),
          `${fmtNumber(counts.nightVoice)} / ${fmtNumber(counts.nightSms)}`,
          fmtNumber(counts.long)
        ]],
        { numbered: true }
      ),
      p(
        `Gece: ${fmtHour(criteria.nightStart)}–${fmtHour(criteria.nightEnd)} arası arama / SMS adedi · ` +
        `Uzun: süre > ${fmtNumber(criteria.longCallSec)} sn (yalnızca aramalar) · ` +
        `Veri: veri oturumu sayısı.`,
        { italic: true }
      )
    )
    const prose = summaryParagraph(counts, fileSummary, criteria)
    if (prose) {
      blocks.push(
        new Paragraph({
          spacing: { before: 140, after: 80 },
          children: [new TextRun({ text: prose, size: 22, color: '666666' })]
        })
      )
    }

    const heat = buildHeatmap(fileRecords, tz)
    if (heat.total > 0 && heatmapImage) {
      blocks.push(
        new Paragraph({
          spacing: { before: 200, after: 60 },
          children: [new TextRun({ text: 'Arama yoğunluğu (gün × saat)', bold: true, size: 20, color: '000000' })]
        }),
        new Paragraph({
          alignment: AlignmentType.CENTER,
          spacing: { after: 140 },
          children: [
            new ImageRun({
              data: heatmapImage,
              transformation: {
                width: 600,
                height: Math.round((600 * HEATMAP_HEIGHT) / HEATMAP_WIDTH)
              },
              altText: {
                name: 'Arama yoğunluğu',
                description: 'Gün ve saat bazında arama yoğunluğu ısı haritası',
                title: 'Arama yoğunluğu (gün × saat)'
              }
            })
          ]
        }),
        note(
          `Sesli aramaların gün ve saate göre dağılımı (toplam ${fmtNumber(heat.total)} arama; en yoğun hücrede ${fmtNumber(heat.max)} arama). ` +
          'Koyu renkler yoğunluğun yüksek olduğu gün ve saatleri gösterir.'
        )
      )
    }

    const counterpartRows = topCounterpartRows(fileRecords, criteria, tz)
    if (counterpartRows.length) {
      blocks.push(
        new Paragraph({
          spacing: { before: 200, after: 60 },
          children: [new TextRun({ text: 'En çok görüşülen numaralar', bold: true, size: 20, color: '000000' })]
        }),
        counterpartTable(counterpartRows),
        note(
          `Ölçütler: en sık görüşülen ${fmtNumber(criteria.topCount)} numara (hat numarası hariç) · gece ${fmtHour(criteria.nightStart)}–${fmtHour(criteria.nightEnd)} · ` +
          `uzun görüşme eşiği ${fmtNumber(criteria.longCallSec)} sn üzeri.`
        )
      )
    }

    const nightRows = topNightRows(fileRecords, criteria, tz)
    if (nightRows.length) {
      blocks.push(
        new Paragraph({
          spacing: { before: 200, after: 60 },
          children: [new TextRun({ text: 'Gece görüşmeleri (ilk 5 numara hariç)', bold: true, size: 20, color: '000000' })]
        }),
        nightTable(nightRows),
        note(
          `Gece ${fmtHour(criteria.nightStart)}–${fmtHour(criteria.nightEnd)} aralığındaki arama ve SMS toplamına göre ` +
          `sıralanan numaralar (en fazla ${fmtNumber(NIGHT_TOP_COUNT)}; en çok görüşülen ilk ${fmtNumber(NIGHT_EXCLUDE_TOP)} numara hariç).`
        )
      )
    }


    return blocks
  }

  if (multiFile) {
    children.push(
      p(
        `Bulgular, hat bazında ayrı ayrı verilmiştir (${fmtNumber(groups.length)} hat). ` +
        'Numara ve operatör bilgisi dosyadaki hat numarasına ve numara bloğuna göre yazılmıştır; ' +
        'numara taşıma nedeniyle güncel operatör farklı olabilir.',
        { italic: true }
      )
    )
  }
  groups.forEach((group, index) => {
    const title = multiFile ? `3.${index + 1} ${groupLine(group)}` : groupLine(group)
    children.push(
      new Paragraph({
        pageBreakBefore: index > 0,
        spacing: { before: 260, after: 40 },
        children: [new TextRun({ text: title, bold: true, size: 24, color: HEAD_FILL })]
      })
    )
    if (multiFile) children.push(p(`Kaynak dosya: ${group.name}`, { italic: true }))
    children.push(...fileBlocks(group.records, heatmapImages?.[index]))
  })

  if (showDuplicates) {
    children.push(
      h('4. Mükerrer kayıtlar', true),
      p(
        `Dosyada, tüm alanları birebir aynı olan ${fmtNumber(extraDuplicates)} satır (${fmtNumber(
          duplicates.length
        )} grup) bulunmaktadır. Dosyadaki toplam satır sayısı ${fmtNumber(records.length)}; bu satırlar tek kayıt ` +
        `sayıldığında geriye ${fmtNumber(analysis.length)} farklı kayıt kalmaktadır. ` +
        (criteria.dedupeDuplicates
          ? 'Rapordaki sayımlar bu satırlar tek kayıt sayılarak yapılmıştır.'
          : 'Rapordaki sayımlar dosyadaki tüm satırlar üzerinden yapılmıştır.')
      ),
      table(
        ['Tarih/Saat', 'Arayan', 'Aranan', 'Süre (sn)', 'Adet'],
        duplicates.slice(0, 20).map((group) => {
          const record = group.records[0]
          return [
            fmtDateTime(record.start, tz),
            formatMsisdn(record.msisdn) || '—',
            record.counterpart ? formatMsisdn(record.counterpart) : '—',
            fmtNumber(record.durationSec),
            fmtNumber(group.count)
          ]
        })
      ),
      note(
        `Aynı tarih, saat, süre ve numaralarla birden fazla kez yer alan satırlar yukarıda gösterilmiştir` +
          (duplicates.length > 20 ? ' (ilk 20 grup).' : '.') +
          ' Tamamı, ayrıca düzenlenen kontrol listesinde (Kontrol-Satirlar.xlsx) yer almaktadır. ' +
          'Bu satırların aynı olayın iki kez kaydı mı, yoksa iki ayrı kayıt mı olduğu dosya içeriğinden tespit edilememektedir.'
      )
    )
  }

  children.push(
    h(showDuplicates ? '5. Sonuç' : '4. Sonuç', true),
    p(
      `Kayıtlar, ${first} – ${last} aralığında toplam ${fmtNumber(summary.total)} kayıt içermektedir. ` +
      (duplicates.length
        ? `(Dosyadaki satır sayısı ${fmtNumber(records.length)}; birebir aynı ${fmtNumber(
            extraDuplicates
          )} satır tek kayıt sayılmıştır.) `
        : '') +
      `Bu kayıtların ${fmtNumber(summary.voice)} adedi sesli görüşme, ${fmtNumber(summary.sms)} adedi SMS, ` +
      `${fmtNumber(summary.data)} adedi veri oturumudur. Toplam görüşme süresi ${fmtDuration(summary.totalDuration)} olarak hesaplanmıştır.`,
      { bold: true }
    ),
    p('Bu bulgular yalnızca dosyadaki kayıtlara dayanır; içerik, kimlik veya hukuki nitelendirme hakkında sonuç içermez.'),
    p(
      'Sınırlılık: Kayıtların içeriği incelenmemiştir; yalnızca dosyadaki teknik alanlar değerlendirilmiştir. ' +
      (duplicates.length
        ? 'Dosyada birebir aynı alanlara sahip satırlar bulunmaktadır; sayımlarda bu satırlar tek kayıt sayılmıştır. '
        : '') +
      'Kayıtların doğruluğu dosyaya ve seçilen saat dilimine bağlıdır. Konum veya cihaz bilgisi dosyada yoksa bu yönde ' +
      'değerlendirme yapılmamıştır. Rapor bilirkişi tarafından gözden geçirilip imzalanmalıdır.'
    ),
    new Paragraph({
      alignment: AlignmentType.RIGHT,
      spacing: { before: 360, after: 60 },
      children: [new TextRun({ text: reportDate, size: BODY_SIZE, color: TEXT_COLOR })]
    }),
    new Paragraph({
      alignment: AlignmentType.RIGHT,
      spacing: { after: 20 },
      children: [new TextRun({ text: profile.fullName || '—', bold: true, size: BODY_SIZE, color: TEXT_COLOR })]
    }),
    new Paragraph({
      alignment: AlignmentType.RIGHT,
      spacing: { after: 20 },
      children: [new TextRun({ text: profile.title || '—', size: BODY_SIZE, color: TEXT_COLOR })]
    })
  )

  const doc = new Document({
    styles: {
      default: {
        document: { run: { font: 'Times New Roman', size: BODY_SIZE, color: TEXT_COLOR } }
      },
      paragraphStyles: [
        {
          id: 'Heading1',
          name: 'Heading 1',
          basedOn: 'Normal',
          next: 'Normal',
          quickFormat: true,
          run: { font: 'Times New Roman', size: 26, bold: true, color: HEAD_FILL },
          paragraph: { spacing: { before: 240, after: 100 }, outlineLevel: 0 }
        }
      ]
    },
    creator: profile.fullName || 'Bilirkişi',
    title: 'Bilirkişi Raporu',
    description: 'Dosya kapsamında bilirkişi raporu',
    sections: [
      {
        properties: {
          page: { margin: { top: MARGIN_Y, right: MARGIN_X, bottom: MARGIN_Y, left: MARGIN_X } }
        },
        children
      }
    ]
  })
  return Packer.toBlob(doc)
}
