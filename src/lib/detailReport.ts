import {
  AlignmentType,
  BorderStyle,
  Document,
  HeadingLevel,
  HeightRule,
  LineRuleType,
  Packer,
  Paragraph,
  Table,
  TableLayoutType,
  TableRow,
  TextRun,
  WidthType
} from 'docx'
import type { CaseInfo, CommunicationRecord, ExpertProfile } from '../types'
import {
  NIGHT_EXCLUDE_TOP,
  fmtHour,
  allCounterpartRows,
  bulguCounts,
  isNightRecord,
  nightCounterpartRows,
  dedupeActive,
  type CounterpartRow,
  type ReportCriteria
} from './criteria'
import { groupByHat, groupBySourceFile, operatorOverridesByHat } from './group'
import { DUPLICATE_PREVIEW, dedupeRecords, duplicateGroups } from './importCheck'
import { formatMsisdn, operatorOf } from './operator'
import {
  BODY_SIZE,
  BORDER_COLOR,
  HEAD_BG,
  HEAD_FILL,
  LINE_SPACING,
  NOTE_SIZE,
  TABLE_SIZE,
  TEXT_COLOR,
  caseDate,
  cell,
  fitColumns,
  reportFooter,
  reportHeader
} from './simpleReport'
import { fmtDate, fmtDateTime, fmtDuration, fmtNumber, fmtRange, fmtTime } from './util'

export interface DetailReportInput {
  profile: ExpertProfile
  caseInfo: CaseInfo
  records: CommunicationRecord[]
  timezone: 'UTC' | 'UTC+3'
  criteria: ReportCriteria
  /** Dosya adına göre kullanıcı tarafından seçilen operatör. */
  operators?: Record<string, string>
}

/** Künye satırları 9 punto. */
const META_SIZE = 18

const PAGE_WIDTH = 11906
const MARGIN_X = 850
const MARGIN_Y = 900
const CONTENT_WIDTH = PAGE_WIDTH - MARGIN_X * 2

const NIGHT_FILL = 'FFD9D9'
const LONG_FILL = 'FFF2CC'
const TOP_COUNT = 5
/** Ek tablolarında satır yüksekliğini düşürmek için 7 punto. */
const DETAIL_TABLE_SIZE = 14
/** Satırları sıkılaştırmak için 0,9 satır aralığı. */
const DETAIL_ROW_LINE = 216
const DETAIL_HEADERS = ['#', 'Numara', 'Tür', 'Tarih', 'Saat', 'Süre (sn)', 'Görüşme aralığı', 'Gece', 'Uzun']
const DETAIL_RATIOS = [560, 1450, 750, 1150, 950, 1050, 1700, 700, 716]

function fitToPage(ratios: number[]): number[] {
  const total = ratios.reduce((sum, value) => sum + value, 0)
  const widths = ratios.map((value) => Math.max(280, Math.round((value * CONTENT_WIDTH) / total)))
  widths[widths.length - 1] += CONTENT_WIDTH - widths.reduce((sum, value) => sum + value, 0)
  return widths
}

const DETAIL_WIDTHS = fitToPage(DETAIL_RATIOS)

interface GridCell {
  text: string
  fill?: string
}

function typeLabel(record: CommunicationRecord): string {
  if (record.type === 'VOICE') return 'Arama'
  if (record.type === 'SMS') return 'SMS'
  return 'Veri'
}

function para(text: string, opts: { size?: number; bold?: boolean; color?: string; after?: number } = {}): Paragraph {
  return new Paragraph({
    alignment: AlignmentType.BOTH,
    spacing: { after: opts.after ?? 100, line: LINE_SPACING, lineRule: LineRuleType.AUTO },
    children: [
      new TextRun({ text, bold: opts.bold, size: opts.size ?? BODY_SIZE, color: opts.color ?? TEXT_COLOR })
    ]
  })
}

/** Künye satırı: alan adları kalın, değerler normal. */
function metaLine(parts: Array<{ text: string; bold?: boolean }>): Paragraph {
  return new Paragraph({
    alignment: AlignmentType.BOTH,
    spacing: { after: 20, line: LINE_SPACING, lineRule: LineRuleType.AUTO },
    children: parts.map(
      (part) => new TextRun({ text: part.text, bold: part.bold, size: META_SIZE, color: TEXT_COLOR })
    )
  })
}

function sectionTitle(text: string, breakPage = false): Paragraph {
  return new Paragraph({
    heading: HeadingLevel.HEADING_1,
    pageBreakBefore: breakPage,
    spacing: { before: 140, after: 60 },
    children: [new TextRun({ text, bold: true, size: 20, color: HEAD_FILL })]
  })
}

function subTitle(text: string): Paragraph {
  return new Paragraph({
    spacing: { before: 160, after: 40 },
    children: [new TextRun({ text, bold: true, size: 18, color: '000000' })]
  })
}

function groupTitle(text: string): Paragraph {
  return new Paragraph({
    spacing: { before: 120, after: 30 },
    children: [new TextRun({ text, bold: true, size: 18, color: HEAD_FILL })]
  })
}

function gridTable(headers: string[], rows: GridCell[][], widths?: number[], compact = Boolean(widths)): Table {
  const border = { style: BorderStyle.SINGLE, size: 2, color: BORDER_COLOR }
  const size = compact ? DETAIL_TABLE_SIZE : TABLE_SIZE
  const pad = compact ? 4 : 60
  const columnWidths =
    widths ?? fitColumns(headers, rows.map((row) => row.map((item) => item.text)), undefined, CONTENT_WIDTH)
  const width = columnWidths.reduce((sum, value) => sum + value, 0)
  const height = { value: compact ? 140 : 420, rule: HeightRule.ATLEAST }

  return new Table({
    layout: TableLayoutType.FIXED,
    width: { size: width, type: WidthType.DXA },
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
      new TableRow({
        tableHeader: true,
        height,
        children: headers.map((header, index) =>
          cell(header, {
            bold: true,
            size,
            width: columnWidths[index],
            pad,
            color: '000000',
            shade: HEAD_BG
          })
        )
      }),
      ...rows.map(
        (row) =>
          new TableRow({
            height,
            children: row.map((item, index) =>
              cell(item.text, {
                width: columnWidths[index],
                size,
                pad,
                line: compact ? DETAIL_ROW_LINE : undefined,
                color: '000000',
                shade: item.fill
              })
            )
          })
      )
    ]
  })
}

function timeRange(record: CommunicationRecord, tz: string): string {
  const start = fmtTime(record.start, tz)
  if (!(record.durationSec > 0)) return start
  const end = new Date(new Date(record.start).getTime() + record.durationSec * 1000).toISOString()
  const sameDay = fmtDate(record.start, tz) === fmtDate(end, tz)
  return `${start} – ${sameDay ? fmtTime(end, tz) : fmtRange(record.start, record.durationSec, tz)}`
}

// sourceRow, sayfadaki satır numarasıdır (başlık satırı 1); dökümde başlık sayılmaz.
function dataRowOf(record: CommunicationRecord): number {
  return record.sourceRow > 1 ? record.sourceRow - 1 : 0
}

function firstDataRow(list: CommunicationRecord[]): number {
  const rows = list.map(dataRowOf).filter((row) => row > 0)
  return rows.length ? Math.min(...rows) : 0
}

export async function generateDetailReportDocx(input: DetailReportInput): Promise<Blob> {
  const { profile, caseInfo, records, timezone, criteria, operators } = input
  const tz = timezone === 'UTC+3' ? 'Europe/Istanbul' : 'UTC'
  const duplicates = duplicateGroups(records)
  const extraDuplicates = duplicates.reduce((sum, group) => sum + group.count - 1, 0)
  const analysis = dedupeActive(criteria) && extraDuplicates > 0 ? dedupeRecords(records) : records
  const groups = groupByHat(analysis)
  const originalByHat = new Map(groupByHat(records).map((group) => [group.number, group.records]))
  const hatOperators = operatorOverridesByHat(groupBySourceFile(records), operators)
  const reportDate = caseDate(caseInfo.reportDate || new Date().toISOString())

  const detailRows = (list: CommunicationRecord[]): GridCell[][] =>
    [...list]
      .sort((a, b) => a.start.localeCompare(b.start))
      .map((record) => {
        const night = isNightRecord(record, criteria, tz)
        const long = criteria.longCallSec > 0 && record.durationSec > criteria.longCallSec
        return [
          { text: dataRowOf(record) ? fmtNumber(dataRowOf(record)) : '—' },
          { text: formatMsisdn(record.counterpart || '—') },
          { text: typeLabel(record) },
          { text: fmtDate(record.start, tz) },
          { text: fmtTime(record.start, tz), fill: night ? NIGHT_FILL : undefined },
          { text: fmtNumber(record.durationSec), fill: long ? LONG_FILL : undefined },
          { text: timeRange(record, tz) },
          { text: night ? 'Evet' : '', fill: night ? NIGHT_FILL : undefined },
          { text: long ? 'Evet' : '', fill: long ? LONG_FILL : undefined }
        ]
      })

  const durationText = (sec: number): string =>
    sec >= 60 ? `${fmtNumber(sec)} sn (${fmtDuration(sec)})` : `${fmtNumber(sec)} sn`

  const countsText = (calls: number, sms: number): string =>
    [calls > 0 ? `${fmtNumber(calls)} arama` : '', sms > 0 ? `${fmtNumber(sms)} SMS` : '']
      .filter(Boolean)
      .join(', ') || 'kayıt yok'

  const topLine = (seq: number, row: CounterpartRow): string =>
    `${seq} — Numara: ${formatMsisdn(row.number)} — ${countsText(row.callCount, row.smsCount)} — ` +
    `Toplam süre ${durationText(row.totalDuration)}`

  const nightLine = (seq: number, row: CounterpartRow): string =>
    `${seq} — Numara: ${formatMsisdn(row.number)} — Gece ${countsText(row.nightCallCount, row.nightSmsCount)} — ` +
    `Gece süresi ${durationText(row.nightDuration)}`

  const children: Array<Paragraph | Table> = [
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { after: 100 },
      children: [
        new TextRun({
          text: 'BİLİRKİŞİ RAPORUNA İLİŞKİN AYRINTILI GÖRÜŞME LİSTESİ',
          bold: true,
          size: 22,
          color: '000000'
        })
      ]
    }),
    metaLine([
      { text: 'MAHKEME: ', bold: true },
      { text: `${caseInfo.court || '—'} — ` },
      { text: 'DOSYA NO: ', bold: true },
      { text: caseInfo.fileNo || '—' }
    ]),
    metaLine([
      { text: 'BİLİRKİŞİ: ', bold: true },
      { text: `${profile.fullName || '—'} — ` },
      { text: 'RAPOR TARİHİ: ', bold: true },
      { text: reportDate }
    ]),
    para(
      `Kriterler: Gece ${fmtHour(criteria.nightStart)}–${fmtHour(criteria.nightEnd)} — ` +
        `Uzun > ${fmtNumber(criteria.longCallSec)} sn. ` +
        'Gece saatleri kırmızı, uzun görüşmeler sarı ile gösterilmiştir.',
      { size: NOTE_SIZE, after: 80 }
    ),
    ...(criteria.listDuplicates && analysis !== records
      ? [
          para(
            `Dosyada tüm alanları birebir aynı olan ${fmtNumber(extraDuplicates)} satır tek kayıt sayılmıştır.`,
            { size: NOTE_SIZE, after: 80 }
          )
        ]
      : [])
  ]

  groups.forEach((group, index) => {
    const number = group.number === '—' ? '—' : formatMsisdn(group.number)
    const operator = hatOperators[group.number] || (group.number === '—' ? '—' : operatorOf(group.number))
    const counts = bulguCounts(group.records, criteria, tz)
    const counterparts = allCounterpartRows(group.records, criteria, tz)
    const top = counterparts.slice(0, TOP_COUNT)
    const busiest = new Set(counterparts.slice(0, NIGHT_EXCLUDE_TOP).map((row) => row.number))
    const nightRows = nightCounterpartRows(group.records, criteria, tz).filter((row) => !busiest.has(row.number))
    let seq = 0
    const recordsOf = (number: string, nightOnly = false) =>
      group.records.filter(
        (record) => (record.counterpart || '—') === number && (!nightOnly || isNightRecord(record, criteria, tz))
      )

    children.push(
      sectionTitle(`${index + 1} — Telefon: ${number} — Operatör: ${operator}`, index > 0),
      para(`Dosya${group.files.length > 1 ? 'lar' : ''}: ${group.files.join(', ')}`, {
        size: 16,
        color: HEAD_FILL,
        after: 60
      }),
      gridTable(
        ['#', 'Toplam kayıt', 'Arama', 'SMS', 'Veri', 'Gece (Arama / SMS)', `Uzun (> ${fmtNumber(criteria.longCallSec)} sn)`],
        [
          [
            { text: fmtNumber(firstDataRow(group.records)) },
            { text: fmtNumber(counts.total) },
            { text: fmtNumber(counts.voice) },
            { text: fmtNumber(counts.sms) },
            { text: fmtNumber(counts.data) },
            { text: `${fmtNumber(counts.nightVoice)} / ${fmtNumber(counts.nightSms)}` },
            { text: fmtNumber(counts.long) }
          ]
        ],
        undefined,
        true
      ),
      subTitle(`En Çok Görüşülen ${Math.min(TOP_COUNT, counterparts.length)} Numara`)
    )

    if (top.length) {
      const topHeaders = [
        '#',
        'Numara',
        'Arama',
        'SMS',
        'Toplam sn',
        'Gece (Arama / SMS)',
        `Uzun (> ${fmtNumber(criteria.longCallSec)} sn)`,
        'İlk',
        'Son'
      ]
      const topRows = top.map((row, rowIndex) => [
        { text: fmtNumber(rowIndex + 1) },
        { text: formatMsisdn(row.number) },
        { text: fmtNumber(row.callCount) },
        { text: fmtNumber(row.smsCount) },
        { text: fmtNumber(row.totalDuration) },
        { text: `${fmtNumber(row.nightCallCount)} / ${fmtNumber(row.nightSmsCount)}` },
        { text: fmtNumber(row.longCount) },
        { text: fmtDate(row.first, tz) },
        { text: fmtDate(row.last, tz) }
      ])
      children.push(
        gridTable(
          topHeaders,
          topRows,
          fitColumns(topHeaders, topRows.map((row) => row.map((item) => item.text)), undefined, CONTENT_WIDTH)
        ),
        subTitle(`Numara Bazında Döküm — İlk ${top.length}`)
      )
      for (const row of top) {
        const list = recordsOf(row.number)
        seq += 1
        children.push(
          groupTitle(topLine(seq, row)),
          gridTable(DETAIL_HEADERS, detailRows(list), DETAIL_WIDTHS)
        )
      }
    }

    children.push(
      subTitle(`İlk ${fmtNumber(NIGHT_EXCLUDE_TOP)} Numara Dışındaki Gece İletişimi`),
      para('Yalnızca gece saatlerine denk gelen kayıtlar; numaraya göre gruplandırılmıştır.', {
        size: NOTE_SIZE,
        after: 120
      })
    )

    if (!nightRows.length) {
      children.push(para('Gece iletişimi bulunmuyor.', { size: NOTE_SIZE }))
    }

    let nightSeq = 0
    for (const row of nightRows) {
      const list = recordsOf(row.number, true)
      nightSeq += 1
      children.push(
        groupTitle(nightLine(nightSeq, row)),
        gridTable(DETAIL_HEADERS, detailRows(list), DETAIL_WIDTHS)
      )
    }

    const fileDuplicates = criteria.listDuplicates ? duplicateGroups(originalByHat.get(group.number) || []) : []
    if (fileDuplicates.length) {
      const fileExtra = fileDuplicates.reduce((sum, item) => sum + item.count - 1, 0)
      children.push(
        subTitle('Mükerrer Kayıtlar'),
        para(
          `Bu numaranın kayıtlarında tüm alanları birebir aynı olan ${fmtNumber(fileExtra)} satır ` +
            `(${fmtNumber(fileDuplicates.length)} grup) bulunmaktadır. Ana raporda ilk ` +
            `${fmtNumber(DUPLICATE_PREVIEW)} grup özetlenmiş; aşağıda tüm grupların satırları verilmiştir. ` +
            (criteria.dedupeDuplicates
              ? 'Her gruptaki ilk satır analizde bırakılmış, diğer satırlar tekrar sayılmıştır.'
              : 'Analizde dosyadaki tüm satırlar sayılmıştır.'),
          { size: NOTE_SIZE, after: 120 }
        )
      )

      fileDuplicates.forEach((item, itemIndex) => {
        const first = item.records[0]
        children.push(
          groupTitle(
            `M${fmtNumber(itemIndex + 1)} — Numara: ${first.counterpart ? formatMsisdn(first.counterpart) : '—'} — ` +
              `${fmtNumber(item.count)} kez — ${fmtDateTime(first.start, tz)}`
          ),
          gridTable(DETAIL_HEADERS, detailRows(item.records), DETAIL_WIDTHS)
        )
      })
    }
  })

  children.push(
    new Paragraph({
      alignment: AlignmentType.RIGHT,
      spacing: { before: 480, after: 60 },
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
    title: 'Ayrıntılı Döküm',
    description: 'Bilirkişi raporuna ilişkin ayrıntılı görüşme listesi',
    sections: [
      {
        properties: {
          page: { margin: { top: MARGIN_Y, right: MARGIN_X, bottom: MARGIN_Y, left: MARGIN_X } }
        },
        headers: { default: reportHeader(caseInfo.fileNo) },
        footers: { default: reportFooter() },
        children
      }
    ]
  })

  return Packer.toBlob(doc)
}
