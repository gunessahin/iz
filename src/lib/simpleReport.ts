import {
  AlignmentType,
  Document,
  HeadingLevel,
  HeightRule,
  ImageRun,
  Packer,
  Paragraph,
  Table,
  TableCell,
  TableRow,
  TextRun,
  VerticalAlign,
  WidthType
} from 'docx'
import type { CaseInfo, EvidenceMeta, ExpertProfile, CommunicationRecord } from '../types'
import { summarize } from './analyze'
import {
  LONGEST_CALL_COUNT,
  NIGHT_EXCLUDE_TOP,
  NIGHT_TOP_COUNT,
  bulguCounts,
  fmtHour,
  longestCallRows,
  topCounterpartRows,
  topNightRows,
  type CounterpartRow,
  type ReportCriteria
} from './criteria'
import { groupBySourceFile, groupLine } from './group'
import { formatMsisdn, operatorOf } from './operator'
import { HEATMAP_HEIGHT, HEATMAP_WIDTH, buildHeatmap } from './heatmap'
import { fmtDate, fmtDateTime, fmtDuration, fmtNumber } from './util'

export interface SimpleReportInput {
  profile: ExpertProfile
  caseInfo: CaseInfo
  records: CommunicationRecord[]
  evidence: EvidenceMeta[]
  timezone: 'UTC' | 'UTC+3'
  criteria: ReportCriteria
  heatmapImages?: Array<Uint8Array | undefined>
}

function caseDate(value: string): string {
  if (!value) return '—'
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    const [year, month, day] = value.split('-')
    return `${day}.${month}.${year}`
  }
  const parsed = new Date(value)
  return Number.isNaN(parsed.getTime()) ? value : fmtDate(parsed.toISOString(), 'Europe/Istanbul')
}

function h(text: string): Paragraph {
  return new Paragraph({
    heading: HeadingLevel.HEADING_1,
    spacing: { before: 240, after: 100 },
    children: [new TextRun({ text, bold: true, size: 26, color: HEAD_FILL })]
  })
}

const BODY_SIZE = 22
const NOTE_SIZE = 18
const HEAD_FILL = '1F4E78'
const TEXT_COLOR = '3F3F3F'

function p(text: string, opts: { bold?: boolean; italic?: boolean } = {}): Paragraph {
  return new Paragraph({
    spacing: { after: 100, line: 276 },
    children: [
      new TextRun({
        text,
        bold: opts.bold,
        italics: opts.italic,
        size: opts.italic ? NOTE_SIZE : BODY_SIZE,
        color: TEXT_COLOR
      })
    ]
  })
}

function bullet(text: string): Paragraph {
  return new Paragraph({ text, bullet: { level: 0 }, spacing: { after: 50, line: 276 } })
}

function cell(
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
    width: opts.width ? { size: opts.width, type: WidthType.PERCENTAGE } : undefined,
    shading: opts.shade ? { fill: opts.shade } : undefined,
    verticalAlign: VerticalAlign.CENTER,
    margins: { top: opts.pad ?? 60, bottom: opts.pad ?? 60, left: 80, right: 80 },
    children: [
      new Paragraph({
        alignment: opts.align ?? AlignmentType.LEFT,
        children: [
          new TextRun({ text, bold: opts.bold, size: opts.size ?? BODY_SIZE, color: opts.color ?? TEXT_COLOR })
        ]
      })
    ]
  })
}

function table(
  headers: string[],
  rows: string[][],
  widths?: number[],
  size?: number,
  opts: { header?: boolean; labelBold?: boolean; pad?: number; numbered?: boolean; highlight?: string[] } = {}
): Table {
  const withHeader = opts.header !== false
  const height = { value: opts.pad ? 520 : 420, rule: HeightRule.ATLEAST }
  const numberWidth = 5
  const baseWidths = widths ?? headers.map(() => 100 / headers.length)
  const sum = baseWidths.reduce((total, width) => total + width, 0) || 1
  const widthsWithNumber = opts.numbered
    ? [numberWidth, ...baseWidths.map((width) => Math.round((width * (100 - numberWidth)) / sum))]
    : baseWidths
  const head = opts.numbered ? ['#', ...headers] : headers
  const body = opts.numbered ? rows.map((row, index) => [String(index + 1), ...row]) : rows
  const highlighted = (label: string) => (opts.highlight ?? []).includes(label)

  return new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    rows: [
      ...(withHeader
        ? [
            new TableRow({
              tableHeader: true,
              height,
              children: head.map((header, i) =>
                cell(header, {
                  bold: true,
                  width: widthsWithNumber[i],
                  shade: highlighted(header) ? HEAD_FILL : 'E8EEF6',
                  color: highlighted(header) ? 'FFFFFF' : TEXT_COLOR,
                  size,
                  pad: opts.pad
                })
              )
            })
          ]
        : []),
      ...body.map(
        (row) =>
          new TableRow({
            height,
            children: row.map((value, i) =>
              cell(value, {
                width: widthsWithNumber[i],
                size,
                pad: opts.pad,
                bold: opts.labelBold && i === 0,
                shade: opts.labelBold && i === 0 ? 'F2F5FA' : undefined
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
  const summary = summarize(records)
  const groups = groupBySourceFile(records)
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
      children: [new TextRun({ text: caseInfo.court || '—', bold: true, size: 26, color: TEXT_COLOR })]
    }),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { after: 220 },
      children: [new TextRun({ text: 'BİLİRKİŞİ RAPORU', bold: true, size: 32, color: TEXT_COLOR })]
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
      [40, 60],
      BODY_SIZE,
      { header: false, labelBold: true }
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
      [15, 24, 19, 8, 15, 14],
      BODY_SIZE,
      { pad: 90, numbered: true, highlight: ['Telefon', 'Operatör'] }
    )
  )
  if (evidence.length) {
    children.push(
      new Paragraph({
        spacing: { before: 60 },
        children: [
          new TextRun({
            text: `SHA-256: ${evidence.map((item) => `${item.name} ${item.sha256}`).join(' · ')}`,
            italics: true,
            size: 15
          })
        ]
      })
    )
  }

  children.push(
    h('3. Bulgular'),
    p(
      'Kayıtlar tarih/saat, yön, tür ve süre alanlarına göre düzenlenmiştir. ' +
      'İnceleme yalnızca dosyadaki kayıtlara dayanır; konuşma veya mesaj içeriği incelenmemiştir.',
      { italic: true }
    )
  )

  const counterpartTable = (rows: CounterpartRow[]) =>
    table(
      ['Numara', 'Arama', 'SMS', 'Toplam sn', 'Gece', 'Uzun', 'İlk', 'Son'],
      rows.map((item) => [
        item.number,
        fmtNumber(item.callCount),
        fmtNumber(item.smsCount),
        fmtNumber(item.totalDuration),
        fmtNumber(item.nightCount),
        fmtNumber(item.longCount),
        fmtDate(item.first, tz),
        fmtDate(item.last, tz)
      ]),
      [17, 8, 7, 13, 8, 8, 15, 15],
      BODY_SIZE,
      { numbered: true, highlight: ['Numara'] }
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
      [34, 22, 22, 22],
      BODY_SIZE,
      { numbered: true, highlight: ['Numara'] }
    )

  const fileBlocks = (fileRecords: CommunicationRecord[], heatmapImage?: Uint8Array): Array<Paragraph | Table> => {
    const blocks: Array<Paragraph | Table> = []
    const fileSummary = summarize(fileRecords)
    const fileFirst = fileSummary.first ? fmtDateTime(fileSummary.first, tz) : '—'
    const fileLast = fileSummary.last ? fmtDateTime(fileSummary.last, tz) : '—'
    const counts = bulguCounts(fileRecords, criteria, tz)

    blocks.push(
      table(
        ['Toplam kayıt', 'Arama', 'SMS', 'Veri', 'Gece', `Uzun (> ${fmtNumber(criteria.longCallSec)} sn)`],
        [[
          fmtNumber(counts.total),
          fmtNumber(counts.voice),
          fmtNumber(counts.sms),
          fmtNumber(counts.data),
          fmtNumber(counts.night),
          fmtNumber(counts.long)
        ]],
        [20, 16, 14, 14, 16, 20],
        BODY_SIZE,
        { numbered: true }
      ),
      p(
        `Gece: ${fmtHour(criteria.nightStart)}–${fmtHour(criteria.nightEnd)} aralığındaki arama ve SMS sayısı. ` +
        `Uzun: süresi ${fmtDuration(criteria.longCallSec)} değerini aşan sesli arama sayısı. ` +
        `İnceleme aralığı ${fileFirst} – ${fileLast}; toplam görüşme süresi ${fmtDuration(fileSummary.totalDuration)}; ` +
        `giden/gelen ${fmtNumber(fileSummary.mo)}/${fmtNumber(fileSummary.mt)}; hat sayısı ${fmtNumber(fileSummary.uniqueHats)}, ` +
        `karşı taraf sayısı ${fmtNumber(fileSummary.uniqueCounterparts)}.`,
        { italic: true }
      )
    )

    const heat = buildHeatmap(fileRecords, tz)
    if (heat.total > 0 && heatmapImage) {
      blocks.push(
        new Paragraph({ spacing: { before: 200, after: 60 }, children: [new TextRun({ text: 'Arama yoğunluğu (gün × saat)', bold: true })] }),
        p(
          `Sesli aramaların gün ve saate göre dağılımı (toplam ${fmtNumber(heat.total)} arama; en yoğun hücrede ${fmtNumber(heat.max)} arama). ` +
          'Koyu renkler yoğunluğun yüksek olduğu gün ve saatleri gösterir.',
          { italic: true }
        ),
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
        })
      )
    }

    const counterpartRows = topCounterpartRows(fileRecords, criteria, tz)
    if (counterpartRows.length) {
      blocks.push(
        new Paragraph({ spacing: { before: 200, after: 60 }, children: [new TextRun({ text: 'En çok görüşülen numaralar', bold: true })] }),
        p(
          `Ölçütler: en sık görüşülen ${fmtNumber(criteria.topCount)} numara · gece ${fmtHour(criteria.nightStart)}–${fmtHour(criteria.nightEnd)} · ` +
          `uzun görüşme eşiği ${fmtDuration(criteria.longCallSec)} üzeri.`,
          { italic: true }
        ),
        counterpartTable(counterpartRows)
      )
    }

    const nightRows = topNightRows(fileRecords, criteria, tz)
    if (nightRows.length) {
      blocks.push(
        new Paragraph({ spacing: { before: 200, after: 60 }, children: [new TextRun({ text: 'Gece görüşmeleri (ilk 5 numara hariç)', bold: true })] }),
        p(
          `Gece ${fmtHour(criteria.nightStart)}–${fmtHour(criteria.nightEnd)} aralığındaki arama ve SMS toplamına göre ` +
          `sıralanan numaralar (en fazla ${fmtNumber(NIGHT_TOP_COUNT)}; en çok görüşülen ilk ${fmtNumber(NIGHT_EXCLUDE_TOP)} numara hariç).`,
          { italic: true }
        ),
        nightTable(nightRows)
      )
    }

    const longestRows = longestCallRows(fileRecords)
    if (longestRows.length) {
      blocks.push(
        new Paragraph({ spacing: { before: 200, after: 60 }, children: [new TextRun({ text: 'En çok konuşma süresi olan 10 kayıt', bold: true })] }),
        p(
          `Konuşma süresine göre en uzun ${fmtNumber(Math.min(LONGEST_CALL_COUNT, longestRows.length))} sesli arama.` +
          (longestRows.some((item) => !item.number) ? ' Numarası dosyada bulunmayan kayıtlar "—" ile gösterilir.' : ''),
          { italic: true }
        ),
        table(
          ['Numara', 'Başlangıç', 'Süre (sn)'],
          longestRows.map((item) => [item.number || '—', fmtDateTime(item.start, tz), fmtNumber(item.durationSec)]),
          [30, 42, 28],
          BODY_SIZE,
          { numbered: true, highlight: ['Numara'] }
        )
      )
    }

    return blocks
  }

  const multiFile = groups.length > 1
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
    if (multiFile) {
      children.push(
        new Paragraph({
          spacing: { before: 260, after: 40 },
          children: [new TextRun({ text: `3.${index + 1} ${groupLine(group)}`, bold: true, size: 24 })]
        }),
        p(`Kaynak dosya: ${group.name}`, { italic: true })
      )
    }
    children.push(...fileBlocks(group.records, heatmapImages?.[index]))
  })

  children.push(
    h('4. Sonuç'),
    p(
      `Kayıtlar, ${first} – ${last} aralığında toplam ${fmtNumber(summary.total)} kayıt içermektedir. ` +
      `Bu kayıtların ${fmtNumber(summary.voice)} adedi sesli görüşme, ${fmtNumber(summary.sms)} adedi SMS, ` +
      `${fmtNumber(summary.data)} adedi veri oturumudur. Toplam görüşme süresi ${fmtDuration(summary.totalDuration)} olarak hesaplanmıştır.`,
      { bold: true }
    ),
    p('Bu bulgular yalnızca dosyadaki kayıtlara dayanır; içerik, kimlik veya hukuki nitelendirme hakkında sonuç içermez.'),
    p(
      'Sınırlılık: Kayıtların içeriği incelenmemiştir; yalnızca dosyadaki teknik alanlar değerlendirilmiştir. ' +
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
    sections: [{ children }]
  })
  return Packer.toBlob(doc)
}
