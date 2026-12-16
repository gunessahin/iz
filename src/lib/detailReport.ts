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
import type { CaseInfo, CommunicationRecord, EvidenceMeta, ExpertProfile } from '../types'
import {
  fmtHour,
  allCounterpartRows,
  bulguCounts,
  isNightRecord,
  nightCounterpartRows,
  nightExcludeCount,
  dedupeActive,
  type CounterpartRow,
  type ReportCriteria
} from './criteria'
import { groupByHat, groupBySourceFile, operatorOverridesByHat } from './group'
import { dedupeRecords, duplicateGroups, identicalEvidenceGroups } from './importCheck'
import { typeLabel } from './labels'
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
  declaredRangeSentence,
  fitColumns,
  parsedDeclaredRange,
  reportFooter,
  reportHeader,
  signatureParagraphs
} from './simpleReport'
import { fmtDate, fmtNumber, fmtTime } from './util'

export interface DetailReportInput {
  profile: ExpertProfile
  caseInfo: CaseInfo
  records: CommunicationRecord[]
  evidence?: EvidenceMeta[]
  timezone: 'UTC' | 'UTC+3'
  criteria: ReportCriteria
  /** Dosya adına göre kullanıcı tarafından seçilen operatör. */
  operators?: Record<string, string>
  anonymized?: boolean
}

/** Künye satırları 9 punto. */
export const META_SIZE = 18

export const PAGE_WIDTH = 11906
export const MARGIN_X = 850
export const MARGIN_Y = 900
export const CONTENT_WIDTH = PAGE_WIDTH - MARGIN_X * 2

export const NIGHT_FILL = 'FFD9D9'
export const LONG_FILL = 'FFF2CC'
/** Döküm tabloları 8 punto. */
export const DETAIL_TABLE_SIZE = 16
/** Satırları sıkılaştırmak için 0,9 satır aralığı. */
export const DETAIL_ROW_LINE = 216
/** Ayrıntılı döküm ve mükerrer tablolarında ortak, sabit ve sıkı satır yüksekliği. */
export const COMPACT_ROW_HEIGHT = 184
export const DETAIL_HEADERS = ['#', 'Numara', 'Tür', 'Tarih', 'Saat', 'Süre (sn)', 'Görüşme aralığı', 'Gece', 'Uzun']
export const DETAIL_HEADERS_WITH_FILE = ['#', 'Dosya', ...DETAIL_HEADERS.slice(1)]
export const DETAIL_RATIOS = [560, 1450, 750, 1150, 950, 1050, 1700, 700, 716]
export const DETAIL_RATIOS_WITH_FILE = [460, 1250, 1300, 680, 1000, 850, 900, 1400, 650, 656]

export function fitToPage(ratios: number[]): number[] {
  const total = ratios.reduce((sum, value) => sum + value, 0)
  const widths = ratios.map((value) => Math.max(280, Math.round((value * CONTENT_WIDTH) / total)))
  widths[widths.length - 1] += CONTENT_WIDTH - widths.reduce((sum, value) => sum + value, 0)
  return widths
}

export const DETAIL_WIDTHS = fitToPage(DETAIL_RATIOS)
export const DETAIL_WIDTHS_WITH_FILE = fitToPage(DETAIL_RATIOS_WITH_FILE)

function declaredRangeNotes(
  evidence: EvidenceMeta[] | undefined,
  files: string[],
  timezone: 'UTC' | 'UTC+3',
  tz: string
): string[] {
  const entries = (evidence || []).flatMap((item) => {
    if (!item.declaredRange || !files.includes(item.name)) return []
    const sentence = declaredRangeSentence(parsedDeclaredRange(item.declaredRange, timezone), tz)
    return sentence ? [{ name: item.name, sentence }] : []
  })
  if (entries.length > 1 && new Set(entries.map((entry) => entry.sentence)).size === 1) {
    return [entries[0].sentence.replace(/^Dosyada /, 'Dosyalarda ')]
  }
  return entries.map((entry) => (files.length > 1 ? `${entry.name}: ${entry.sentence}` : entry.sentence))
}

export interface GridCell {
  text: string
  fill?: string
}

export function para(text: string, opts: { size?: number; bold?: boolean; color?: string; after?: number } = {}): Paragraph {
  return new Paragraph({
    alignment: AlignmentType.BOTH,
    spacing: { after: opts.after ?? 100, line: LINE_SPACING, lineRule: LineRuleType.AUTO },
    children: [
      new TextRun({ text, bold: opts.bold, size: opts.size ?? BODY_SIZE, color: opts.color ?? TEXT_COLOR })
    ]
  })
}

/** Künye satırı: alan adları kalın, değerler normal. */
export function metaLine(parts: Array<{ text: string; bold?: boolean }>): Paragraph {
  return new Paragraph({
    alignment: AlignmentType.BOTH,
    spacing: { after: 20, line: LINE_SPACING, lineRule: LineRuleType.AUTO },
    children: parts.map(
      (part) => new TextRun({ text: part.text, bold: part.bold, size: META_SIZE, color: TEXT_COLOR })
    )
  })
}

export function sectionTitle(text: string, breakPage = false): Paragraph {
  return new Paragraph({
    heading: HeadingLevel.HEADING_1,
    pageBreakBefore: breakPage,
    spacing: { before: 140, after: 60 },
    children: [new TextRun({ text, bold: true, size: 20, color: HEAD_FILL })]
  })
}

export function subTitle(text: string): Paragraph {
  return new Paragraph({
    spacing: { before: 160, after: 40 },
    children: [new TextRun({ text, bold: true, size: 18, color: '000000' })]
  })
}

export function groupTitle(text: string): Paragraph {
  return new Paragraph({
    spacing: { before: 120, after: 30 },
    children: [new TextRun({ text, bold: true, size: 18, color: HEAD_FILL })]
  })
}

export function gridTable(headers: string[], rows: GridCell[][], widths?: number[], compact = Boolean(widths)): Table {
  const border = { style: BorderStyle.SINGLE, size: 2, color: BORDER_COLOR }
  const size = compact ? DETAIL_TABLE_SIZE : TABLE_SIZE
  const pad = compact ? 4 : 60
  const columnWidths =
    widths ?? fitColumns(headers, rows.map((row) => row.map((item) => item.text)), undefined, CONTENT_WIDTH)
  const width = columnWidths.reduce((sum, value) => sum + value, 0)
  const height = compact
    ? { value: COMPACT_ROW_HEIGHT, rule: HeightRule.EXACT }
    : { value: 420, rule: HeightRule.ATLEAST }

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

export function timeRange(record: CommunicationRecord, tz: string): string {
  const start = fmtTime(record.start, tz)
  if (!(record.durationSec > 0)) return start
  const end = new Date(new Date(record.start).getTime() + record.durationSec * 1000).toISOString()
  const sameDay = fmtDate(record.start, tz) === fmtDate(end, tz)
  const days = Math.max(1, Math.ceil(record.durationSec / 86400))
  return `${start} – ${fmtTime(end, tz)}${sameDay ? '' : ` (+${days} gün)`}`
}

// sourceRow, sayfadaki satır numarasıdır (başlık satırı 1); dökümde başlık sayılmaz.
export function dataRowOf(record: CommunicationRecord): number {
  return record.sourceRow > 1 ? record.sourceRow - 1 : 0
}

export function firstDataRow(list: CommunicationRecord[]): number {
  const rows = list.map(dataRowOf).filter((row) => row > 0)
  return rows.length ? Math.min(...rows) : 0
}

export async function generateDetailReportDocx(input: DetailReportInput): Promise<Blob> {
  const { profile, caseInfo, records, evidence, timezone, criteria, operators, anonymized } = input
  const tz = timezone === 'UTC+3' ? 'Europe/Istanbul' : 'UTC'
  const duplicates = duplicateGroups(records)
  const extraDuplicates = duplicates.reduce((sum, group) => sum + group.count - 1, 0)
  const sameHashGroups = identicalEvidenceGroups(evidence || [])
  const multiSource = new Set(records.map((record) => record.sourceFile || record.evidenceId || '—')).size > 1
  const analysis = dedupeActive(criteria) && extraDuplicates > 0 ? dedupeRecords(records) : records
  const voiceSms = analysis.filter((record) => record.type === 'VOICE' || record.type === 'SMS')
  const hasIncoming = voiceSms.some((record) => record.direction === 'MT' || record.direction === 'SMS-MT')
  const onlyOutgoing =
    voiceSms.length > 0 && voiceSms.every((record) => record.direction === 'MO' || record.direction === 'SMS-MO')
  const noIncoming = voiceSms.length > 0 && !hasIncoming
  const groups = groupByHat(analysis)
  const hatOperators = operatorOverridesByHat(groupBySourceFile(records), operators)
  const reportDate = caseDate(caseInfo.reportDate || new Date().toISOString())

  const detailRows = (list: CommunicationRecord[], showFile: boolean): GridCell[][] =>
    [...list]
      .sort((a, b) => a.start.localeCompare(b.start))
      .map((record) => {
        const night = isNightRecord(record, criteria, tz)
        const long = criteria.longCallSec > 0 && record.durationSec > criteria.longCallSec
        const row: GridCell[] = [
          { text: dataRowOf(record) ? fmtNumber(dataRowOf(record)) : '—' },
          { text: formatMsisdn(record.counterpart || '—') },
          { text: typeLabel(record.type) },
          { text: fmtDate(record.start, tz) },
          { text: fmtTime(record.start, tz), fill: night ? NIGHT_FILL : undefined },
          { text: fmtNumber(record.durationSec), fill: long ? LONG_FILL : undefined },
          { text: record.type === 'VOICE' ? timeRange(record, tz) : '—' },
          { text: night ? 'Evet' : '—', fill: night ? NIGHT_FILL : undefined },
          { text: long ? 'Evet' : '—', fill: long ? LONG_FILL : undefined }
        ]
        return showFile ? [row[0], { text: record.sourceFile || '—' }, ...row.slice(1)] : row
      })

  const kindCounts = (
    list: CommunicationRecord[]
  ): { voice: number; sms: number; data: number; other: number } => ({
    voice: list.filter((record) => record.type === 'VOICE').length,
    sms: list.filter((record) => record.type === 'SMS').length,
    data: list.filter((record) => record.type === 'DATA').length,
    other: list.filter((record) => record.type !== 'VOICE' && record.type !== 'SMS' && record.type !== 'DATA').length
  })

  const kindText = (counts: ReturnType<typeof kindCounts>): string =>
    [
      `${fmtNumber(counts.voice)} Arama`,
      `${fmtNumber(counts.sms)} SMS`,
      ...(counts.data > 0 ? [`${fmtNumber(counts.data)} Veri`] : []),
      ...(counts.other > 0 ? [`${fmtNumber(counts.other)} Diğer`] : [])
    ].join(', ')

  const topLine = (seq: number, row: CounterpartRow, list: CommunicationRecord[]): string => {
    const counts = kindCounts(list)
    return (
      `${seq} — Numara: ${formatMsisdn(row.number)} — ${fmtNumber(list.length)} kayıt ` +
      `(${kindText(counts)}) · Toplam ${fmtNumber(row.totalDuration)} sn`
    )
  }

  const nightLine = (seq: number, row: CounterpartRow, list: CommunicationRecord[]): string => {
    const counts = kindCounts(list)
    return (
      `${seq} — Numara: ${formatMsisdn(row.number)} — ${fmtNumber(list.length)} Gece Kaydı ` +
      `(${kindText(counts)}) · Toplam ${fmtNumber(row.nightDuration)} sn`
    )
  }

  const topLimit = nightExcludeCount(criteria)
  const tzLabel = timezone === 'UTC+3' ? 'Europe/Istanbul (UTC+3)' : 'UTC'
  const duplicateNote =
    extraDuplicates > 0
      ? `${multiSource ? 'Dosyalarda birebir' : 'Birebir'} aynı olan satırlarda ` +
        `${fmtNumber(extraDuplicates)} satır fazladır; ` +
        (dedupeActive(criteria)
          ? multiSource
            ? 'bu satırlar her dosya içinde tek kayıt sayılmıştır. '
            : 'bu satırlar tek kayıt sayılmıştır. '
          : 'sayımlar tüm satırlar üzerinden yapılmıştır. ') +
        'Mükerrer satırların tamamı EK-2 Mükerrer Kayıtlar Listesi’nde gösterilmiştir.'
      : ''

  const children: Array<Paragraph | Table> = [
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { after: 100 },
      children: [
        new TextRun({
          text: 'EK-1 — BİLİRKİŞİ RAPORUNA İLİŞKİN AYRINTILI GÖRÜŞME LİSTESİ',
          bold: true,
          size: 22,
          color: '000000'
        })
      ]
    }),
    metaLine([
      ...((caseInfo.court || '').trim() ? [{ text: 'MAHKEME: ', bold: true }, { text: `${caseInfo.court} — ` }] : []),
      { text: 'DOSYA NO: ', bold: true },
      { text: caseInfo.fileNo || '—' }
    ]),
    metaLine([
      { text: 'BİLİRKİŞİ: ', bold: true },
      { text: `${profile.fullName || '—'} — ` },
      { text: 'RAPOR TARİHİ: ', bold: true },
      { text: reportDate }
    ]),
    ...(anonymized
      ? [
          para('Bu anonim örnekte dosya adları, kişi bilgileri ve numaralar gizlenmiş, tarihler kaydırılmıştır.', {
            size: NOTE_SIZE,
            after: 60
          })
        ]
      : []),
    ...(onlyOutgoing
      ? [
          para(
            'Dosyada yalnızca giden arama/SMS kayıtları bulunmaktadır; gelen yönlü kayıt dosyada yer almamaktadır.',
            { size: NOTE_SIZE, after: 60 }
          )
        ]
      : noIncoming
        ? [para('Dosyada gelen yönlü arama/SMS kaydı bulunmamaktadır.', { size: NOTE_SIZE, after: 60 })]
        : []),
    para(
      `Kriterler: Gece ${fmtHour(criteria.nightStart)}–${fmtHour(criteria.nightEnd)} — ` +
        `Uzun > ${fmtNumber(criteria.longCallSec)} sn. ` +
        'Gece saatleri kırmızı, uzun görüşmeler sarı ile gösterilmiştir.',
      { size: NOTE_SIZE, after: 60 }
    ),
    para(
      `Bu döküm, inceleme tercihi olarak her hattın en çok görüşülen numaralarından en fazla ilk ${fmtNumber(topLimit)} numarayı, bunlar dışındaki gece ` +
        'iletişimini ve numara dökümüne girmeyen veri/diğer kayıtlarını kapsar. Diğer numaralara ait arama/SMS ' +
        'kayıtları ayrıca dökümlenmemiştir. Tablodaki # kaynak dosyadaki veri satırı numarasıdır; numara grubu ' +
        'başlığındaki sıra ise hat içindeki sıradır.',
      { size: NOTE_SIZE, after: 60 }
    ),
    para(`Tarih ve saatler ${tzLabel} dilimine göre gösterilmiştir.`, { size: NOTE_SIZE, after: 60 }),
    ...(duplicateNote ? [para(duplicateNote, { size: NOTE_SIZE, after: 80 })] : []),
    ...(sameHashGroups.length
      ? [
          para(
            `Aynı SHA-256 özetine sahip dosyalar: ${sameHashGroups
              .map((names) => names.join(' ile '))
              .join('; ')}. Bu dosyalar aynı içeriği taşıyor olabilir; dosyalar arasında tekilleştirme yapılmamıştır.`,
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
    const top = counterparts.slice(0, topLimit)
    const busiest = new Set(top.map((row) => row.number))
    const nightRows = nightCounterpartRows(group.records, criteria, tz).filter((row) => !busiest.has(row.number))
    let seq = 0
    const recordsOf = (number: string, nightOnly = false) =>
      group.records.filter(
        (record) => (record.counterpart || '—') === number && (!nightOnly || isNightRecord(record, criteria, tz))
      )

    const rangeNotes = declaredRangeNotes(evidence, group.files, timezone, tz)
    const showFile = group.files.length > 1
    const detailHeaders = showFile ? DETAIL_HEADERS_WITH_FILE : DETAIL_HEADERS
    const detailWidths = showFile ? DETAIL_WIDTHS_WITH_FILE : DETAIL_WIDTHS
    children.push(
      sectionTitle(`${index + 1} — Telefon: ${number} — Operatör: ${operator}`, index > 0),
      para(`Dosya${group.files.length > 1 ? 'lar' : ''}: ${group.files.join(', ')}`, {
        size: 16,
        color: HEAD_FILL,
        after: 60
      }),
      ...(rangeNotes.length ? [para(rangeNotes.join(' '), { size: NOTE_SIZE, after: 60 })] : []),
      gridTable(
        ['#', 'Toplam kayıt', 'Arama', 'SMS', 'Veri', 'Diğer', 'Gece (Arama / SMS)', `Uzun (> ${fmtNumber(criteria.longCallSec)} sn)`],
        [
          [
            { text: '1' },
            { text: fmtNumber(counts.total) },
            { text: fmtNumber(counts.voice) },
            { text: fmtNumber(counts.sms) },
            { text: fmtNumber(counts.data) },
            { text: fmtNumber(counts.other) },
            { text: `${fmtNumber(counts.nightVoice)} / ${fmtNumber(counts.nightSms)}` },
            { text: fmtNumber(counts.long) }
          ]
        ],
        undefined,
        true
      )
    )

    if (top.length) {
      children.push(subTitle(`En Çok Görüşülen ${top.length} Numara`))
      const topHeaders = [
        '#',
        'Numara',
        'Arama',
        'SMS',
        'Veri',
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
        { text: fmtNumber(row.dataCount) },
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
          groupTitle(topLine(seq, row, list)),
          gridTable(detailHeaders, detailRows(list, showFile), detailWidths)
        )
      }
    }

    if (!top.length) {
      children.push(para('Bu hat için arama/SMS numarası bulunmuyor.', { size: NOTE_SIZE }))
    }

    if (nightRows.length) {
      children.push(
        subTitle(`İlk ${fmtNumber(topLimit)} Numara Dışındaki Gece İletişimi`),
        para('Yalnızca gece saatlerine denk gelen kayıtlar; numaraya göre gruplandırılmıştır.', {
          size: NOTE_SIZE,
          after: 120
        })
      )

      let nightSeq = 0
      for (const row of nightRows) {
        const list = recordsOf(row.number, true)
        nightSeq += 1
        children.push(
          groupTitle(nightLine(nightSeq, row, list)),
          gridTable(detailHeaders, detailRows(list, showFile), detailWidths)
        )
      }
    }

    const topNumbers = new Set(top.map((row) => row.number))
    const otherRecords = group.records.filter(
      (record) =>
        (record.type === 'DATA' || record.type === 'OTHER') &&
        !(record.counterpart && topNumbers.has(record.counterpart))
    )
    if (otherRecords.length) {
      children.push(
        subTitle(`Veri ve Diğer Kayıtlar — ${fmtNumber(otherRecords.length)}`),
        para('Numara bazında döküme girmeyen veri ve diğer kayıtlar aşağıda listelenmiştir.', {
          size: NOTE_SIZE,
          after: 120
        }),
        gridTable(detailHeaders, detailRows(otherRecords, showFile), detailWidths)
      )
    }
  })

  children.push(
    para(
      'Sınırlılık: Bu döküm yalnızca dosyadaki teknik alanlara dayanmaktadır; kayıt içeriği, kimlik, kesin ' +
        'konum veya hukuki nitelendirme değerlendirilmemiştir. Kayıtların doğruluğu sunulan dosyanın ' +
        'doğruluğuna bağlıdır. Operatör bilgileri dosyada belirtildiği veya yükleme sırasında seçildiği ' +
        'şekildedir.',
      { size: NOTE_SIZE, after: 120 }
    ),
    ...signatureParagraphs(profile, reportDate, 480, BODY_SIZE, true)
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
    title: 'Ayrıntılı Görüşme Listesi',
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
