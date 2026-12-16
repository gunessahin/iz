import {
  AlignmentType,
  BorderStyle,
  Document,
  Footer,
  Header,
  HeadingLevel,
  HeightRule,
  ImageRun,
  LineRuleType,
  Packer,
  PageNumber,
  Paragraph,
  Table,
  TableCell,
  TableLayoutType,
  TableRow,
  Tab,
  TabStopType,
  TextRun,
  VerticalAlign,
  WidthType
} from 'docx'
import type { CaseInfo, DeclaredRange, EvidenceMeta, ExpertProfile, CommunicationRecord } from '../types'
import { summarize, type Summary } from './analyze'
import {
  NIGHT_TOP_COUNT,
  MAX_TOP_COUNT,
  allCounterpartRows,
  bulguCounts,
  nightExcludeCount,
  nightRowsExcludingBusiest,
  isNightRecord,
  dedupeActive,
  fmtHour,
  topCounterpartRows,
  topNightRows,
  type CounterpartRow,
  type ReportCriteria
} from './criteria'
import { groupBySourceFile, operatorOverridesByHat, reportSections } from './group'
import { formatMsisdn, operatorOf } from './operator'
import { dedupeRecords, duplicateGroups, identicalEvidenceGroups } from './importCheck'
import { DAY_LABELS, HEATMAP_HEIGHT, HEATMAP_WIDTH, buildHeatmap, type HeatmapData } from './heatmap'
import { countSuffix, fmtDate, fmtDateTime, fmtDuration, fmtNumber, fmtTime, parseDateTime, possessiveSuffix } from './util'



function joinWithVe(items: string[]): string {
  if (items.length <= 1) return items[0] || ''
  return `${items.slice(0, -1).join(', ')} ve ${items[items.length - 1]}`
}



/** "ilk N numaraya" / tek numara için "numaraya" ifadesi. */
function firstNPhrase(count: number): string {
  return count > 1 ? `ilk ${fmtNumber(count)} numaraya` : 'numaraya'
}

/** Kayıtların tarih aralığını tek kayıt, aynı gün ve farklı gün durumlarına göre yazar. */
function rangeSentence(first: string, last: string, tz: string): string {
  if (!first || !last) return ''
  const firstDay = fmtDate(first, tz)
  const lastDay = fmtDate(last, tz)
  const start = fmtTime(first, tz)
  const end = fmtTime(last, tz)
  if (firstDay === lastDay) {
    return start === end
      ? `Kayıt tarihi ${firstDay} ${start} olarak tespit edilmiştir.`
      : `Kayıtlar ${firstDay} tarihinde ${start}–${end} aralığındadır.`
  }
  return `Kayıtların tarih aralığı ${fmtDateTime(first, tz)} – ${fmtDateTime(last, tz)} olarak tespit edilmiştir.`
}

export interface ParsedDeclaredRange {
  first: string
  last: string
  hasTime: boolean
}

export function parsedDeclaredRange(
  range: DeclaredRange | undefined,
  timezone: 'UTC' | 'UTC+3'
): ParsedDeclaredRange | null {
  if (!range) return null
  const first = parseDateTime(range.start, '', timezone).iso
  const last = parseDateTime(range.end, '', timezone).iso
  return first && last ? { first, last, hasTime: range.hasTime } : null
}

/** Dosyanın kendi bildirdiği sorgu aralığını, kayıtların ilk/son tarihinden ayrı yazar. */
export function declaredRangeSentence(
  range: ParsedDeclaredRange | null,
  tz: string,
  subject = 'Dosyada'
): string {
  if (!range) return ''
  const first = range.hasTime ? fmtDateTime(range.first, tz) : fmtDate(range.first, tz)
  const last = range.hasTime ? fmtDateTime(range.last, tz) : fmtDate(range.last, tz)
  return `${subject} bildirilen tarih aralığı ${first} – ${last} olarak tespit edilmiştir.`
}

/** Hat sayısına göre "X numaralı hat" / "X, Y ve Z numaralı hatlar" / "N hat" ifadesi. */
function hatLabel(summary: Summary): string {
  const hats = summary.byMsisdn.map((item) => item.msisdn).filter(Boolean)
  if (hats.length === 1) return `${formatMsisdn(hats[0])} numaralı hat`
  if (hats.length > 1 && hats.length <= 3) {
    return `${joinWithVe(hats.map((hat) => formatMsisdn(hat)))} numaralı hatlar`
  }
  if (hats.length > 3) return `${fmtNumber(hats.length)} hat`
  return ''
}

/** "X (Operatör), Y (Operatör) numaralı hatlara ait" / "Dosyada yer alan N hatta ait" ifadesi. */
function hatListPhrase(summary: Summary, overrides?: Record<string, string>): string {
  const hats = summary.byMsisdn.map((item) => item.msisdn).filter(Boolean)
  if (!hats.length) return ''
  const label = (hat: string) => {
    const operator = overrides?.[hat] || operatorOf(hat)
    return operator && operator !== '—' ? `${formatMsisdn(hat)} (${operator})` : formatMsisdn(hat)
  }
  if (hats.length > 3) return `Dosyada yer alan ${fmtNumber(hats.length)} hatta ait`
  return hats.length === 1
    ? `${label(hats[0])} numaralı hatta ait`
    : `${joinWithVe(hats.map(label))} numaralı hatlara ait`
}

/** Sunulan makama göre kapanış cümlesi: mahkeme, savcılık, kolluk veya diğer. */
function closingSentence(court: string): string {
  const lower = court.toLocaleLowerCase('tr')
  if (/savcılı/.test(lower)) return ' bilgilerinize sunulmak üzere saygıyla arz olunur'
  if (/mahkeme/.test(lower)) return ', Sayın Mahkemenizin takdir ve değerlendirmelerine saygıyla arz olunur'
  if (/emniyet|jandarma|kolluk|müdürlüğü|komutanlığı/.test(lower)) return ' bilgilerinize sunulmuştur'
  return ' saygıyla sunulur'
}

/** Maddelerin sonuna sırasıyla virgül ve nokta koyar. */
/** Tablonun altındaki, sayıları cümle içinde açıklayan paragraf. */
function summaryParagraph(
  counts: ReturnType<typeof bulguCounts>,
  summary: Summary,
  criteria: ReportCriteria,
  contactCount = summary.uniqueCounterparts
): string {
  const hatPhrase = hatLabel(summary)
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
  const extras: string[] = []
  if (counts.data > 0) extras.push(`${fmtNumber(counts.data)} veri kaydı`)
  if (counts.other > 0) extras.push(`${fmtNumber(counts.other)} sınıflandırılamayan kayıt`)

  const smsPrefix = main.length ? (summary.uniqueHats > 1 ? 'ayrıca aynı hatlar üzerinden ' : 'ayrıca aynı hat üzerinden ') : ''
  const body = [
    main.length ? joinWithVe(main) : '',
    sms.length ? smsPrefix + joinWithVe(sms) : '',
    extras.length ? `${main.length || sms.length ? 'ayrıca ' : ''}${joinWithVe(extras)} bulunduğu` : ''
  ].filter(Boolean).join('; ')
  if (!body) return ''

  const second =
    contactCount > 0
      ? `İnceleme ${fmtNumber(summary.uniqueHats)} hat ve ` +
        `${fmtNumber(contactCount)} farklı numarayı kapsamaktadır.`
      : `İnceleme ${fmtNumber(summary.uniqueHats)} hattı kapsamaktadır.`

  return `${hatPhrase ? `${hatPhrase} üzerinden ` : 'İncelenen kayıtlarda '}${body} tespit edilmiştir. ${second}`
}


const percent = (part: number, total: number): number =>
  total > 0 && part > 0 ? Math.max(1, Math.round((part / total) * 100)) : 0

const hourRange = (hour: number): string => `${fmtHour(hour)}–${fmtHour((hour + 1) % 24)}`

/** Isı haritasının ne gösterdiğini sayılardan yola çıkarak anlatan paragraf. */
function heatmapParagraph(heat: HeatmapData, criteria: ReportCriteria, summary: Summary): string {
  if (heat.total === 0) return ''
  const peak = heat.hourTotals.reduce((best, count, hour) => (count > heat.hourTotals[best] ? hour : best), 0)
  const top = heat.hourTotals
    .map((count, hour) => ({ count, hour }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 3)
  const topShare = percent(top.reduce((sum, item) => sum + item.count, 0), heat.total)
  const busiestDay = heat.dayTotals.reduce((best, count, day) => (count > heat.dayTotals[best] ? day : best), 0)

  let cellDay = 0
  let cellHour = 0
  heat.counts.forEach((row, day) =>
    row.forEach((count, hour) => {
      if (count > heat.counts[cellDay][cellHour]) {
        cellDay = day
        cellHour = hour
      }
    })
  )

  const nightTotal = heat.hourTotals.reduce((sum, count, hour) => {
    const night = criteria.nightStart <= criteria.nightEnd
      ? hour >= criteria.nightStart && hour < criteria.nightEnd
      : hour >= criteria.nightStart || hour < criteria.nightEnd
    return sum + (night ? count : 0)
  }, 0)

  const label = hatLabel(summary)
  const subject = label ? `${label} üzerinden gerçekleşen aramalar` : 'Aramalar'
  const activeHours = heat.hourTotals.filter((count) => count > 0).length
  const spread = activeHours >= 8
    ? `${subject} gün içine yayılmış görünmekle birlikte`
    : `${subject} günün belirli saatlerinde toplanmıştır;`
  const sentences = [
    `${spread} en yoğun saat ${hourRange(peak)} aralığıdır (${fmtNumber(heat.hourTotals[peak])} arama).`
  ]
  const hours = top.map((item) => fmtHour(item.hour)).join(', ')
  if (topShare === 100) {
    sentences.push(`Tüm aramalar ${hours} saatlerinde toplanmıştır.`)
  } else if (topShare >= 90) {
    sentences.push(`Aramaların tamamına yakını (%${topShare}) ${hours} saatlerinde toplanmıştır.`)
  } else if (topShare >= 40) {
    sentences.push(`Aramaların %${topShare}${countSuffix(topShare, 'poss')} ${hours} saatlerinde toplanmıştır.`)
  }
  sentences.push(
    `En çok arama ${DAY_LABELS[busiestDay]} günü (${fmtNumber(heat.dayTotals[busiestDay])} arama), ` +
    `en yoğun tek hücre ${DAY_LABELS[cellDay]} ${hourRange(cellHour)} aralığıdır (${fmtNumber(heat.counts[cellDay][cellHour])} arama).`
  )
  const nightShare = percent(nightTotal, heat.total)
  if (nightShare > 0) {
    sentences.push(
      `Gece saatlerine (${fmtHour(criteria.nightStart)}–${fmtHour(criteria.nightEnd)}) düşen aramalar ` +
      `toplamın %${nightShare}${countSuffix(nightShare, 'acc')} oluşturmaktadır.`
    )
  }
  return sentences.join(' ')
}


/** "En çok görüşülen numaralar" tablosunun üstündeki giriş paragrafı. */
function counterpartParagraph(
  rows: CounterpartRow[],
  allRows: CounterpartRow[],
  summary: Summary
): string {
  const label = hatLabel(summary)
  const subject = label ? `${label} üzerinden` : 'İncelenen kayıtlar üzerinden'
  const intro =
    `${subject} toplam ${fmtNumber(allRows.length)} farklı numara ile iletişim kurulduğu tespit edilmiş; ` +
    `en çok görüşülen ${firstNPhrase(rows.length)} ait bilgiler aşağıda listelenmiştir.`

  const first = rows[0]
  const firstContacts = first.callCount + first.smsCount
  const allContacts = allRows.reduce((sum, row) => sum + row.callCount + row.smsCount, 0)
  const share = percent(firstContacts, allContacts)
  const tieNote =
    rows.length > 1 && rows[0].callCount === rows[1].callCount
      ? ' Arama sayısı eşit olan numaralar numara sırasına göre listelenmiştir.'
      : ''
  if (share < 5) return `${intro}${tieNote}`
  const activity =
    first.callCount > 0 && first.smsCount > 0
      ? `${fmtNumber(first.callCount)} arama kaydı ve ${fmtNumber(first.smsCount)} SMS kaydı bulunmaktadır`
      : first.callCount > 0
        ? `${fmtNumber(first.callCount)} arama kaydı bulunmakta olup SMS kaydı bulunmamaktadır`
        : `${fmtNumber(first.smsCount)} SMS kaydı bulunmakta olup arama kaydı bulunmamaktadır`
  return (
    `${intro} İlk sıradaki ${formatMsisdn(first.number)} numarasıyla ${activity}; ` +
    `bu, tüm numaralarla kurulan iletişimin %${share}${countSuffix(share, 'acc')} oluşturmaktadır.${tieNote}`
  )
}


/** "Gece iletişimi" tablosunun üstündeki giriş paragrafı. */
function nightParagraph(
  rows: CounterpartRow[],
  total: number,
  summary: Summary,
  criteria: ReportCriteria
): string {
  const label = hatLabel(summary)
  const subject = label ? `${label} üzerinden` : 'İncelenen kayıtlar üzerinden'
  const night = `${fmtHour(criteria.nightStart)}–${fmtHour(criteria.nightEnd)}`
  return (
    `${subject} en çok görüşülen ilk ${fmtNumber(nightExcludeCount(criteria))} numara dışında, gece saatlerinde (${night}) ` +
    `toplam ${fmtNumber(total)} farklı numara ile iletişim kurulduğu tespit edilmiş olup, ` +
    `bu numaralardan en çok görüşülen ${firstNPhrase(rows.length)} ait bilgiler ` +
    'aşağıda listelenmiştir.'
  )
}

export interface SimpleReportInput {
  profile: ExpertProfile
  caseInfo: CaseInfo
  records: CommunicationRecord[]
  evidence: EvidenceMeta[]
  timezone: 'UTC' | 'UTC+3'
  criteria: ReportCriteria
  /** Bölüm sırasına göre ısı haritası görselleri. */
  heatmapImages?: Array<Uint8Array | undefined>
  /** Dosya adına göre kullanıcı tarafından seçilen operatör. */
  operators?: Record<string, string>
  /** Anonim örnek: dosya adları, kişi bilgileri ve numaralar gizlenmiştir. */
  anonymized?: boolean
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


/** Üst bilgi: solda dosya numarası, sağda rapor adı. */
export function reportHeader(fileNo: string): Header {
  return new Header({
    children: [
      new Paragraph({
        tabStops: [{ type: TabStopType.RIGHT, position: 11906 - MARGIN_X * 2 }],
        border: { bottom: { style: BorderStyle.SINGLE, size: 4, color: BORDER_COLOR, space: 4 } },
        children: [
          new TextRun({
            text: `DOSYA NO: ${fileNo || '—'}`.toLocaleUpperCase('tr'),
            size: NOTE_SIZE,
            color: TEXT_COLOR
          }),
          new TextRun({
            children: [new Tab(), 'Bilirkişi Raporu'.toLocaleUpperCase('tr')],
            size: NOTE_SIZE,
            color: TEXT_COLOR
          })
        ]
      })
    ]
  })
}

/** Alt bilgi: sağda sayfa numarası (1/11). */
export function reportFooter(): Footer {
  return new Footer({
    children: [
      new Paragraph({
        alignment: AlignmentType.RIGHT,
        children: [
          new TextRun({ children: [PageNumber.CURRENT], size: NOTE_SIZE, color: TEXT_COLOR }),
          new TextRun({ text: '/', size: NOTE_SIZE, color: TEXT_COLOR }),
          new TextRun({ children: [PageNumber.TOTAL_PAGES], size: NOTE_SIZE, color: TEXT_COLOR })
        ]
      })
    ]
  })
}

export const BODY_SIZE = 22
export const NOTE_SIZE = 16
export const HEAD_FILL = '1F4E78'
export const HEAD_BG = 'DEEBF7'
export const TEXT_COLOR = '666666'
export const TABLE_SIZE = 18
export const BORDER_COLOR = 'BFC8D2'
/** Satır aralığı 1,35 (Word: çoklu %135). 240 twip = tek satır. */
export const LINE_SPACING = 324

function p(text: string, opts: { bold?: boolean; italic?: boolean; indent?: boolean } = {}): Paragraph {
  return new Paragraph({
    alignment: opts.indent ? AlignmentType.JUSTIFIED : AlignmentType.BOTH,
    indent: opts.indent ? { firstLine: 709 } : undefined,
    spacing: { before: opts.indent ? 80 : undefined, after: opts.indent ? 160 : 100, line: LINE_SPACING, lineRule: LineRuleType.AUTO },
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

/** Çizgili madde: “–” işareti ve askı girintisi. */
function dashItem(text: string): Paragraph {
  return new Paragraph({
    alignment: AlignmentType.JUSTIFIED,
    indent: { left: 709, hanging: 300 },
    spacing: { after: 60, line: LINE_SPACING, lineRule: LineRuleType.AUTO },
    children: [
      new TextRun({ text: '–', size: BODY_SIZE, color: TEXT_COLOR }),
      new TextRun({ children: [new Tab()], size: BODY_SIZE, color: TEXT_COLOR }),
      new TextRun({ text, size: BODY_SIZE, color: TEXT_COLOR })
    ]
  })
}

/** İki yana yaslı, ilk satırı girintili gri açıklama paragrafı. */
function proseParagraph(text: string): Paragraph {
  return new Paragraph({
    alignment: AlignmentType.JUSTIFIED,
    indent: { firstLine: 709 },
    spacing: { before: 60, after: 120, line: LINE_SPACING, lineRule: LineRuleType.AUTO },
    children: [new TextRun({ text, size: 22, color: '666666' })]
  })
}

function note(text: string): Paragraph {
  return new Paragraph({
    alignment: AlignmentType.BOTH,
    spacing: { before: 80, after: 120, line: LINE_SPACING, lineRule: LineRuleType.AUTO },
    children: [new TextRun({ text, size: NOTE_SIZE, color: TEXT_COLOR })]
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
    line?: number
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
        spacing: { before: 0, after: 0, line: opts.line ?? 240, lineRule: LineRuleType.AUTO },
        children: [
          new TextRun({ text, bold: opts.bold, size: opts.size ?? TABLE_SIZE, color: opts.color ?? '000000' })
        ]
      })
    ]
  })
}

export const PAGE_TEXT_WIDTH = 10206
const HEATMAP_DISPLAY_WIDTH = Math.round(PAGE_TEXT_WIDTH / 15)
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

export function table(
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

/** Sağa dayalı imza bloğu: tarih, ad soyad, unvan ve isteğe bağlı sicil/ek alan. */
export function signatureParagraphs(
  profile: ExpertProfile,
  reportDate: string,
  before = 360,
  size = BODY_SIZE,
  includeProfileDetails = false
): Paragraph[] {
  const lines: Paragraph[] = [
    new Paragraph({
      alignment: AlignmentType.RIGHT,
      spacing: { before, after: 60 },
      children: [new TextRun({ text: reportDate, size, color: TEXT_COLOR })]
    }),
    new Paragraph({
      alignment: AlignmentType.RIGHT,
      spacing: { after: 20 },
      children: [new TextRun({ text: profile.fullName || '—', bold: true, size, color: TEXT_COLOR })]
    }),
    new Paragraph({
      alignment: AlignmentType.RIGHT,
      spacing: { after: 20 },
      children: [new TextRun({ text: profile.title || '—', size, color: TEXT_COLOR })]
    })
  ]
  if (includeProfileDetails) {
    for (const text of [profile.sicilNo ? `Sicil No: ${profile.sicilNo}` : '', profile.field]) {
      if (!text) continue
      lines.push(
        new Paragraph({
          alignment: AlignmentType.RIGHT,
          spacing: { after: 20 },
          children: [new TextRun({ text, size, color: TEXT_COLOR })]
        })
      )
    }
  }
  return lines
}

export async function generateSimpleReportDocx(input: SimpleReportInput): Promise<Blob> {
  const { profile, caseInfo, records, evidence, timezone, criteria, heatmapImages, operators, anonymized } = input
  const tz = timezone === 'UTC+3' ? 'Europe/Istanbul' : 'UTC'
  const duplicates = duplicateGroups(records)
  const sameHashGroups = identicalEvidenceGroups(evidence)
  const sourceCount = new Set(records.map((record) => record.sourceFile || record.evidenceId || '—')).size
  const analysis = dedupeActive(criteria) && duplicates.length ? dedupeRecords(records) : records
  const summary = summarize(analysis)
  const voiceSms = analysis.filter((record) => record.type === 'VOICE' || record.type === 'SMS')
  const hasIncoming = voiceSms.some((record) => record.direction === 'MT' || record.direction === 'SMS-MT')
  const onlyOutgoing =
    voiceSms.length > 0 && voiceSms.every((record) => record.direction === 'MO' || record.direction === 'SMS-MO')
  const noIncoming = voiceSms.length > 0 && !hasIncoming
  const hasLocation = analysis.some((record) => record.cellId || record.lac || record.imei || record.imsi || record.ip)
  const nightVoiceSeconds = analysis
    .filter((record) => record.type === 'VOICE' && isNightRecord(record, criteria, tz))
    .reduce((sum, record) => sum + record.durationSec, 0)
  const groups = groupBySourceFile(analysis)
  const rawGroups = groupBySourceFile(records)
  const sections = reportSections(analysis, operators)
  const showRawCounts = dedupeActive(criteria) && duplicates.length > 0
  const rawCountFor = (group: { id: string; name: string }): number =>
    rawGroups.find((raw) => raw.id === group.id)?.records.length ??
    rawGroups.find((raw) => raw.name === group.name)?.records.length ??
    0

  const declaredRanges = evidence
    .map((item) => parsedDeclaredRange(item.declaredRange, timezone))
    .filter((range): range is ParsedDeclaredRange => Boolean(range))
  const uniqueDeclaredRanges = new Set(
    declaredRanges.map((range) => `${range.first}|${range.last}|${range.hasTime}`)
  )
  const globalRangeLine =
    declaredRanges.length === 0
      ? rangeSentence(summary.first, summary.last, tz)
      : declaredRanges.length === evidence.length && uniqueDeclaredRanges.size === 1
        ? declaredRangeSentence(declaredRanges[0], tz, evidence.length > 1 ? 'Dosyalarda' : 'Dosyada')
        : 'Dosyalarda bildirilen tarih aralıkları farklı veya eksiktir; her dosyanın bildirdiği aralık kendi bölümünde gösterilmiştir.'
  const declaredFirsts = new Set(declaredRanges.map((range) => fmtDate(range.first, tz)))
  const declaredLasts = new Set(declaredRanges.map((range) => fmtDate(range.last, tz)))

  const reportDate = caseDate(caseInfo.reportDate || new Date().toISOString())

  const fileRows = groups.map((group) => {
    const counts = new Map<string, number>()
    for (const record of group.records) {
      if (record.msisdn) counts.set(record.msisdn, (counts.get(record.msisdn) || 0) + 1)
    }
    const [main] = [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    const fileSummary = summarize(group.records)
    const number = main ? `${formatMsisdn(main[0])}${counts.size > 1 ? ` (+${counts.size - 1} hat)` : ''}` : '—'
    const countsCell = showRawCounts
      ? [fmtNumber(rawCountFor(group)), fmtNumber(group.records.length)]
      : [fmtNumber(group.records.length)]
    return [
      group.name,
      number,
      operators?.[group.id] || operators?.[group.name] || (main ? operatorOf(main[0]) : '—'),
      ...countsCell,
      fileSummary.first ? fmtDate(fileSummary.first, tz) : '—',
      fileSummary.last ? fmtDate(fileSummary.last, tz) : '—'
    ]
  })
  for (const item of evidence) {
    if (!groups.some((group) => group.id === item.id || (group.id === group.name && group.name === item.name))) {
      fileRows.push(showRawCounts ? [item.name, '—', '—', '0', '0', '—', '—'] : [item.name, '—', '—', '0', '—', '—'])
    }
  }

  const children: Array<Paragraph | Table> = [
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { after: 40 },
      children: [
        new TextRun({
          text: (caseInfo.court || 'SAYIN HÂKİMLİĞE').toLocaleUpperCase('tr'),
          bold: true,
          size: 26,
          color: '000000'
        })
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
    h('Görevlendirme Konusu'),
    p(
      caseInfo.assignmentSubject ||
        'Görevlendirme yazısında ayrıca bir konu belirtilmemiştir; inceleme, dosyada sunulan iletişim ' +
          'kayıtlarının teknik incelemesiyle sınırlıdır.',
      { indent: true }
    ),
    h('İnceleme Materyali')
  ]

  if (caseInfo.material) children.push(p(caseInfo.material))
  else if (fileRows.length) {
    children.push(p(`İnceleme materyali, ${fmtNumber(fileRows.length)} kaynak dosyadan oluşmaktadır.`))
  }
  const materialHeaders = showRawCounts
    ? ['Kaynak / Dosya', 'Telefon', 'Operatör', 'Kayıt (ham)', 'Kayıt (tekrarsız)', 'İlk', 'Son']
    : ['Kaynak / Dosya', 'Telefon', 'Operatör', 'Kayıt', 'İlk', 'Son']
  children.push(
    table(
      materialHeaders,
      fileRows,
      { pad: 90, numbered: true, flex: 1 }
    ),
    note(
      timezone === 'UTC+3'
        ? 'Kaynak dosyadaki tarih ve saatler Türkiye saatidir; rapor da Europe/Istanbul (UTC+3) diliminde gösterilmiştir.' +
            (evidence.some((item) => item.declaredRange)
              ? ' İlk/Son, okunan kayıtların ilk ve son tarihini gösterir.'
              : '')
        : 'Tarih ve saatler UTC diliminde gösterilmiştir.' +
            (evidence.some((item) => item.declaredRange)
              ? ' İlk/Son, okunan kayıtların ilk ve son tarihini gösterir.'
              : '')
    ),
    note('İnceleme materyali, mahkeme dosyasından alınan kaynak dosyalardan oluşmaktadır.'),
    ...(onlyOutgoing
      ? [
          note(
            'Dosyada yalnızca giden arama/SMS kayıtları bulunmaktadır; gelen yönlü kayıt dosyada yer almamaktadır.'
          )
        ]
      : noIncoming
        ? [note('Dosyada gelen yönlü arama/SMS kaydı bulunmamaktadır.')]
        : []),
    ...(analysis.length && !hasLocation
      ? [
          note(
            'Kayıtlarda tarih, saat, süre ve karşı numara bulunmaktadır; hücre, IMEI, IMSI veya konum bilgisi yer almamaktadır.'
          )
        ]
      : [])
  )

  const readNotes = evidence.flatMap((item) => {
    const skipped = item.skippedRows?.length || 0
    const mismatch =
      item.declaredCount !== undefined &&
      item.parsedRows !== undefined &&
      item.declaredCount !== item.parsedRows
    if (!skipped && !mismatch) return []
    const parts = [
      item.declaredCount !== undefined ? `bildirilen ${fmtNumber(item.declaredCount)}` : '',
      item.parsedRows !== undefined ? `okunan ${fmtNumber(item.parsedRows)}` : '',
      skipped > 0 ? `atlanan ${fmtNumber(skipped)}` : ''
    ].filter(Boolean)
    const details = (item.skippedRows || [])
      .slice(0, 3)
      .map((row) => `satır ${row.row}: ${row.reason.replace(/[.\s]+$/, '')}`)
      .join('; ')
    const more = skipped > 3 ? `; … ve ${fmtNumber(skipped - 3)} satır daha` : ''
    return [
      note(
        `${item.name}: ${parts.join(', ')}.` +
          (details ? ` Okunamayan ${details}${more}.` : '') +
          (duplicates.length ? ' Ayrıntılar EK-2 Mükerrer Kayıtlar Listesi’ndeki atlanan satırlar bölümündedir.' : '')
      )
    ]
  })
  children.push(...readNotes)

  if (fileRows.some((row) => row[2] && row[2] !== '—')) {
    children.push(
      note(
        'Operatör bilgileri, dosyada belirtildiği veya yükleme sırasında seçildiği şekilde gösterilmiştir.'
      )
    )
  }

  const ocrFiles = evidence.filter((item) => item.usedOcr).map((item) => item.name)
  if (ocrFiles.length) {
    children.push(
      note(
        `OCR kullanılan dosyalar: ${ocrFiles.join(', ')}. OCR ile okunan verilerde doğruluk, taranmış ` +
          'belgenin kalitesine bağlıdır.'
      )
    )
  }

  const hashedEvidence = evidence.filter((item) => item.sha256)
  if (hashedEvidence.length) {
    children.push(
      note(
        anonymized
          ? 'Bu anonim örnekte dosya adları, kişi bilgileri ve numaralar gizlenmiş, tarihler kaydırılmıştır. Dosya özetleri:'
          : 'Ham dosyalar değiştirilmeden incelenmiştir. SHA-256 özetleri:'
      )
    )
    for (const item of hashedEvidence) {
      children.push(note(`${item.name}: ${item.sha256}`))
    }
  }
  if (sameHashGroups.length) {
    children.push(
      note(
        `Aynı SHA-256 özetine sahip dosyalar: ${sameHashGroups
          .map((names) => names.join(' ile '))
          .join('; ')}. Bu dosyalar aynı içeriği taşıyor olabilir; sayımlar dosya bazında ayrı yapılmış, ` +
          'dosyalar arasında tekilleştirme yapılmamıştır.'
      )
    )
  }
  if (fileRows.length > 1) {
    children.push(
      new Paragraph({
        spacing: { before: 60, after: 120, line: LINE_SPACING, lineRule: LineRuleType.AUTO },
        children: [
          new TextRun({
            text: `Bu rapor, aynı davaya ait ${fmtNumber(fileRows.length)} kaynak dosyayı birlikte kapsar.`,
            size: NOTE_SIZE,
            color: TEXT_COLOR
          })
        ]
      })
    )
  }

  const multiFile = fileRows.length > 1

  const nightHours = `${fmtHour(criteria.nightStart)}–${fmtHour(criteria.nightEnd)}`
  const nightExtraHats = groups.filter(
    (group) => nightRowsExcludingBusiest(group.records, criteria, tz).length > 0
  ).length
  const topLimit = Math.max(1, Math.min(MAX_TOP_COUNT, criteria.topCount || 1))
  const topCount = fmtNumber(topLimit)
  const dataOtherOutsideTop = groups.some((group) => {
    const topNumbers = new Set(
      allCounterpartRows(group.records, criteria, tz)
        .slice(0, topLimit)
        .map((row) => row.number)
    )
    return group.records.some(
      (record) =>
        (record.type === 'DATA' || record.type === 'OTHER') &&
        !(record.counterpart && topNumbers.has(record.counterpart))
    )
  })
  const hatPhrase = hatListPhrase(summary, operatorOverridesByHat(groups, operators))
  const steps: string[] = []
  if (heatmapImages?.some(Boolean)) {
    steps.push('Her bir hat için gün ve saat bazında görüşme yoğunluğunu gösteren ısı haritaları hazırlanmıştır')
  }
  if (summary.total > 0) {
    const longClause =
      criteria.longCallSec > 0 ? ` ile ${fmtNumber(criteria.longCallSec)} saniyeyi aşan görüşmeler` : ''
    steps.push(
      `Her hattın en çok görüşülen numaraları (en fazla ilk ${topCount}) belirlenerek bu numaralarla yapılan ` +
        `arama, SMS ve veri sayıları incelenmiş; gece saatlerindeki (${nightHours}) görüşmeler${longClause} tespit edilmiştir`
    )
  }
  if (nightExtraHats > 0) {
    steps.push(
      `En çok görüşülen ilk ${fmtNumber(nightExcludeCount(criteria))} numara dışında gece saatlerinde görüşülen numaralar incelenerek en fazla ` +
        `gece görüşmesi yapılan ilk ${fmtNumber(NIGHT_TOP_COUNT)} numara belirlenmiştir`
    )
  }
  const hasDuplicates = duplicates.length > 0
  const duplicateStep = hasDuplicates
    ? `${sourceCount > 1 ? 'Dosyalarda' : 'Dosyada'} tüm alanları birebir aynı olan satırlar mükerrer ` +
      'kayıt olarak tespit edilmiş; ' +
      (dedupeActive(criteria)
        ? 'her gruptan bir satır bırakılarak inceleme tekrarsız kayıtlar üzerinden yapılmıştır. '
        : 'sayımlar dosyadaki tüm satırlar üzerinden yapılmıştır. ') +
      'Mükerrer satırların tamamı, raporun eki olan EK-2 Mükerrer Kayıtlar Listesi’nde gösterilmiştir.' +
      (sameHashGroups.length ? ' Aynı SHA-256 özetine sahip dosyalar arasında tekilleştirme yapılmamıştır.' : '')
    : ''
  const annexItems = [
    `Her hat için en çok görüşülen numaralara ait ayrıntılı görüşme dökümleri (en fazla ilk ${topCount} numara)`
  ]
  if (hasDuplicates) {
    annexItems.push(
      'Mükerrer kayıtların dosya, telefon numarası ve dosyadaki satır numarasıyla gösterildiği EK-2 Mükerrer Kayıtlar Listesi'
    )
  }
  if (nightExtraHats > 0) {
    annexItems.push(
      `En çok görüşülen ilk ${fmtNumber(nightExcludeCount(criteria))} numara dışında gece saatlerinde görüşülen numaralara ait ayrıntılı görüşme dökümleri`
    )
  }
  if (dataOtherOutsideTop) {
    annexItems.push('Numara dökümüne girmeyen veri ve diğer kayıtlara ait dökümler')
  }

  children.push(
    h('Bulgular', true),
    p(
      'Kayıtlar tarih/saat, tür ve süre alanlarına göre düzenlenmiştir. ' +
        'İnceleme yalnızca dosyadaki kayıtlara dayanmaktadır; konuşma veya mesaj içeriği incelenmemiştir. ' +
        (summary.total && globalRangeLine ? `${globalRangeLine} ` : '') +
        'Bulgular, kaynak dosya bazında ayrı ayrı verilmiş; her dosyanın hatları ayrıca belirtilmiştir ' +
        `(${sourceCount > 1 ? `${fmtNumber(sourceCount)} dosya, ` : ''}${fmtNumber(summary.uniqueHats)} hat).`,
      { indent: true }
    ),
    ...(steps.length
      ? [
          p('İnceleme kapsamında aşağıdaki yöntem izlenmiştir:', { indent: true }),
          ...steps.map((text) => dashItem(`${text}.`))
        ]
      : []),
    ...(duplicateStep ? [p(duplicateStep, { indent: true })] : [])
  )

  const counterpartTable = (rows: CounterpartRow[]) =>
    table(
      ['Numara', 'Arama', 'SMS', 'Veri', 'Toplam sn', 'Gece (Arama / SMS)', `Uzun (> ${fmtNumber(criteria.longCallSec)} sn)`, 'İlk', 'Son'],
      rows.map((item) => [
        formatMsisdn(item.number),
        fmtNumber(item.callCount),
        fmtNumber(item.smsCount),
        fmtNumber(item.dataCount),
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
      ['Numara', 'Gece (Arama / SMS)', 'Gece toplam sn'],
      rows.map((item) => [
        formatMsisdn(item.number),
        `${fmtNumber(item.nightCallCount)} / ${fmtNumber(item.nightSmsCount)}`,
        fmtNumber(item.nightDuration)
      ]),
      { numbered: true }
    )

  const fileBlocks = (
    fileRecords: CommunicationRecord[],
    heatmapImage?: Uint8Array,
    originalRecords: CommunicationRecord[] = fileRecords,
    declaredRange?: DeclaredRange
  ): Array<Paragraph | Table> => {
    const blocks: Array<Paragraph | Table> = []
    const fileSummary = summarize(fileRecords)
    const counts = bulguCounts(fileRecords, criteria, tz)

    const duplicateGroupsOfFile = duplicateGroups(originalRecords)
    const fileDuplicateRows = duplicateGroupsOfFile.reduce((sum, item) => sum + item.count - 1, 0)
    const rangeLine =
      declaredRangeSentence(parsedDeclaredRange(declaredRange, timezone), tz) ||
      rangeSentence(fileSummary.first, fileSummary.last, tz)
    const total = fmtNumber(originalRecords.length)
    const duplicateRecordsOfFile = duplicateGroupsOfFile.flatMap((item) => item.records)
    const duplicateGroupRows = duplicateRecordsOfFile.length
    const duplicateKinds = [
      ['SMS', duplicateRecordsOfFile.filter((record) => record.type === 'SMS').length],
      ['arama', duplicateRecordsOfFile.filter((record) => record.type === 'VOICE').length],
      ['veri', duplicateRecordsOfFile.filter((record) => record.type === 'DATA').length],
      ['diğer', duplicateRecordsOfFile.filter((record) => record.type === 'OTHER').length]
    ] as const
    const duplicateBreakdown = duplicateKinds.some(([, count]) => count > 0)
      ? ` Bu satırların ${duplicateKinds
          .filter(([, count]) => count > 0)
          .map(([label, count]) => `${fmtNumber(count)} tanesi ${label}`)
          .join(', ')} kaydıdır.`
      : ''
    const listLine =
      'Mükerrer satırların tamamı, dosya numarası, telefon numarası ve dosyadaki satır numarasıyla birlikte ' +
      'raporun eki olan EK-2 Mükerrer Kayıtlar Listesi’nde gösterilmiştir.'
    const doubtLine =
      'Bu satırların aynı olayın iki kez kaydı mı, yoksa iki ayrı kayıt mı olduğu dosya içeriğinden ' +
      'tespit edilememektedir.'
    const intro =
      duplicateGroupRows === 0
        ? `İnceleme, bu bölümde yer alan ${total} kayıt üzerinden yapılmıştır. ${rangeLine}`
        : dedupeActive(criteria)
          ? `Bu bölümde yer alan toplam ${total} kaydın ${fmtNumber(
              duplicateGroupRows
            )} satırı, tüm alanları birebir aynı olan mükerrer kayıtlardır (${fmtNumber(
              duplicateGroupsOfFile.length
            )} grup).${duplicateBreakdown} Her gruptan bir satır bırakılmış, kalan ${fmtNumber(
              fileDuplicateRows
            )} satır tekrar sayılmadan inceleme ${fmtNumber(
              dedupeRecords(originalRecords).length
            )} kayıt üzerinden yapılmıştır. ${listLine} ${doubtLine} ${rangeLine}`
          : `Bu bölümde, tüm alanları birebir aynı olan ${fmtNumber(
              duplicateGroupRows
            )} satır (${fmtNumber(duplicateGroupsOfFile.length)} grup) bulunmaktadır.${duplicateBreakdown} ` +
            `Sayımlar dosyadaki tüm satırlar (${total} kayıt) üzerinden yapılmıştır. ${listLine} ${doubtLine} ${rangeLine}`

    blocks.push(
      p(intro, { indent: true }),
      table(
        ['Toplam kayıt', 'Arama', 'SMS', 'Veri', 'Diğer', 'Gece (Arama / SMS)', `Uzun (> ${fmtNumber(criteria.longCallSec)} sn)`],
        [[
          fmtNumber(counts.total),
          fmtNumber(counts.voice),
          fmtNumber(counts.sms),
          fmtNumber(counts.data),
          fmtNumber(counts.other),
          `${fmtNumber(counts.nightVoice)} / ${fmtNumber(counts.nightSms)}`,
          fmtNumber(counts.long)
        ]],
        { numbered: true }
      ),
      p(
        [
          `Gece: ${fmtHour(criteria.nightStart)}–${fmtHour(criteria.nightEnd)} arası arama / SMS adedi`,
          `Uzun: süre > ${fmtNumber(criteria.longCallSec)} sn (yalnızca aramalar)`,
          ...(counts.data > 0 ? ['Veri: veri oturumu sayısı'] : []),
          ...(counts.other > 0 ? ['Diğer: sınıflandırılamayan kayıtlar'] : [])
        ].join(' · ') + '.',
        { italic: true }
      )
    )
    const allRows = allCounterpartRows(fileRecords, criteria, tz)
    const prose = summaryParagraph(counts, fileSummary, criteria, allRows.length)
    if (prose) {
      blocks.push(
        proseParagraph(prose)
      )
    }

    const heat = buildHeatmap(fileRecords, tz)
    if (heat.total > 0 && heatmapImage) {
      blocks.push(
        new Paragraph({
          spacing: { before: 200, after: 60 },
          children: [new TextRun({ text: 'Arama yoğunluğu (gün × saat)', bold: true, size: 20, color: '000000' })]
        }),
        proseParagraph(heatmapParagraph(heat, criteria, fileSummary)),
        new Paragraph({
          alignment: AlignmentType.CENTER,
          spacing: { after: 140 },
          children: [
            new ImageRun({
              data: heatmapImage,
              transformation: {
                width: HEATMAP_DISPLAY_WIDTH,
                height: Math.round((HEATMAP_DISPLAY_WIDTH * HEATMAP_HEIGHT) / HEATMAP_WIDTH)
              },
              altText: {
                name: 'Arama yoğunluğu',
                description: 'Gün ve saat bazında arama yoğunluğu ısı haritası',
                title: 'Arama yoğunluğu (gün × saat)'
              }
            })
          ]
        }),
        note('Hücre içindeki sayı o gün ve saatteki arama adedidir; koyu renk yoğunluğu gösterir.')
      )
    }

    const counterpartRows = topCounterpartRows(fileRecords, criteria, tz)
    if (counterpartRows.length) {
      blocks.push(
        new Paragraph({
          spacing: { before: 200, after: 60 },
          children: [new TextRun({ text: 'En çok görüşülen numaralar', bold: true, size: 20, color: '000000' })]
        }),
        proseParagraph(counterpartParagraph(counterpartRows, allRows, fileSummary)),
        counterpartTable(counterpartRows),
        note(
          `En çok görüşülen ${fmtNumber(counterpartRows.length)} numara gösterilmiştir; ` +
          'inceleme tercihi olarak en fazla ilk ' + fmtNumber(criteria.topCount) + ' numara alınmıştır. ' +
          'Sıralama önce arama adedine, arama adedi eşitse SMS adedine, o da eşitse toplam süreye göre yapılmıştır. ' +
          'Ayrıntılar ekte yer almaktadır.'
        )
      )
    }

    const nightRows = topNightRows(fileRecords, criteria, tz)
    if (nightRows.length) {
      const nightTotal = nightRowsExcludingBusiest(fileRecords, criteria, tz).length
      blocks.push(
        new Paragraph({
          spacing: { before: 200, after: 60 },
          children: [
            new TextRun({
              text: `Gece iletişimi (ilk ${fmtNumber(nightExcludeCount(criteria))} numara hariç)`,
              bold: true,
              size: 20,
              color: '000000'
            })
          ]
        }),
        proseParagraph(nightParagraph(nightRows, nightTotal, fileSummary, criteria)),
        nightTable(nightRows),
        note(
          `Gece ${fmtHour(criteria.nightStart)}–${fmtHour(criteria.nightEnd)} aralığındaki arama ve SMS toplamına göre ` +
          `sıralanan numaralar (en fazla ${fmtNumber(NIGHT_TOP_COUNT)}; en çok görüşülen ilk ${fmtNumber(nightExcludeCount(criteria))} numara hariç). ` +
          'Ayrıntılar ekte yer almaktadır.'
        )
      )
    }

    return blocks
  }

  const originalBySection = new Map(
    reportSections(records, operators).map((section) => [section.id, section.records])
  )

  sections.forEach((section, index) => {
    const prefix = multiFile ? `3.${index + 1} — ` : `${index + 1} — `
    const title = `${prefix}${section.number} — ${section.operator}`
    children.push(
      new Paragraph({
        pageBreakBefore: index > 0,
        spacing: { before: 260, after: 140, line: LINE_SPACING, lineRule: LineRuleType.AUTO },
        children: [new TextRun({ text: title, bold: true, size: 24, color: HEAD_FILL })]
      })
    )
    if (multiFile) children.push(p(`Kaynak dosya: ${section.fileName}`, { italic: true }))
    const fileEvidence = evidence.find(
      (item) => item.id === section.fileId || item.name === section.fileName
    )
    children.push(
      ...fileBlocks(
        section.records,
        heatmapImages?.[index],
        originalBySection.get(section.id) || section.records,
        fileEvidence?.declaredRange
      )
    )
  })

  const globalCounts = bulguCounts(analysis, criteria, tz)
  const duplicateExtra = duplicates.reduce((sum, group) => sum + group.count - 1, 0)
  const hasSkipped = evidence.some((item) => (item.skippedRows?.length || 0) > 0)
  const hasOcr = evidence.some((item) => item.usedOcr)
  const resultSentences: string[] = []
  if (summary.total > 0) {
    const categories = [
      `${fmtNumber(globalCounts.voice)} arama`,
      `${fmtNumber(globalCounts.sms)} SMS`,
      ...(globalCounts.data > 0 ? [`${fmtNumber(globalCounts.data)} veri`] : []),
      ...(globalCounts.other > 0 ? [`${fmtNumber(globalCounts.other)} diğer`] : [])
    ]
    resultSentences.push(
      `${hatPhrase ? `${hatPhrase} ` : 'İncelenen kayıtlarda '}toplam ${fmtNumber(globalCounts.total)} kayıt ` +
        `(${categories.join(', ')}) incelenmiştir.`
    )
    resultSentences.push(globalRangeLine)
    if (summary.first && summary.last && declaredRanges.length && declaredRanges.length === evidence.length) {
      const actualFirst = fmtDate(summary.first, tz)
      const actualLast = fmtDate(summary.last, tz)
      if (!declaredFirsts.has(actualFirst) || !declaredLasts.has(actualLast)) {
        resultSentences.push(
          summary.first === summary.last
            ? `Okunan kayıtların tarihi ${fmtDateTime(summary.first, tz)} olarak tespit edilmiştir.`
            : actualFirst === actualLast
              ? `Okunan kayıtlar ${actualFirst} tarihinde ${fmtTime(summary.first, tz)}–${fmtTime(
                  summary.last,
                  tz
                )} aralığındadır.`
              : `Okunan kayıtların tarih aralığı ${fmtDateTime(summary.first, tz)} – ${fmtDateTime(summary.last, tz)} ` +
                  'olarak tespit edilmiştir.'
        )
      }
    }
    const nightParts = [
      globalCounts.nightVoice > 0 ? `${fmtNumber(globalCounts.nightVoice)} arama kaydı` : '',
      globalCounts.nightSms > 0 ? `${fmtNumber(globalCounts.nightSms)} SMS kaydı` : ''
    ].filter(Boolean)
    if (nightParts.length) {
      resultSentences.push(
        `Gece saatlerinde ${joinWithVe(nightParts)} bulunmaktadır.` +
          (nightVoiceSeconds > 0
            ? ` Gece saatlerinde yapılan aramaların toplam süresi ${fmtDuration(nightVoiceSeconds)}.`
            : '')
      )
    }
    if (globalCounts.long > 0) {
      resultSentences.push(
        `${fmtNumber(globalCounts.long)} arama, ${fmtNumber(criteria.longCallSec)} saniyeyi aşmaktadır.`
      )
    }
    if (duplicateExtra > 0) {
      resultSentences.push(
        (dedupeActive(criteria)
          ? `Ham kayıt sayısı ${fmtNumber(records.length)}, tekrarsız kayıt sayısı ${fmtNumber(analysis.length)}; `
          : '') +
          `${sourceCount > 1 ? 'Dosyalarda toplam' : 'Dosyada'} ${fmtNumber(duplicateExtra)} satır fazladır; ` +
          (dedupeActive(criteria)
            ? 'bu satırlar tek kayıt sayılmış, sayımlar tekrarsız kayıtlar üzerinden yapılmıştır.'
            : 'sayımlar tüm satırlar üzerinden yapılmıştır.') +
          (sameHashGroups.length ? ' Aynı SHA-256 özetine sahip dosyalar arasında tekilleştirme yapılmamıştır.' : '')
      )
    }
  } else {
    resultSentences.push('İncelenecek kayıt bulunmamaktadır.')
  }

  const limitation =
    'Sınırlılık: Bulgular yalnızca dosyadaki teknik alanlara dayanmaktadır; kayıt içeriği, kimlik, kesin konum ' +
    'veya hukuki nitelendirme değerlendirilmemiştir. Kayıtların doğruluğu sunulan dosyanın doğruluğuna bağlıdır.' +
    (hasSkipped ? ' Okunamayan satırlar raporda ayrıca belirtilmiştir.' : '') +
    (hasOcr ? ' OCR ile okunan verilerde doğruluk, taranmış belgenin kalitesine bağlıdır.' : '') +
    ' Operatör bilgileri dosyada belirtildiği veya yükleme sırasında seçildiği şekildedir.'

  children.push(
    h('Sonuç', true),
    p(resultSentences.filter(Boolean).join(' '), { indent: true }),
    p(limitation, { indent: true }),
    p('Ayrıca rapor ekinde aşağıdaki ayrıntılı dökümler yer almaktadır:', { indent: true }),
    ...annexItems.map((text) => dashItem(`${text}.`)),
    p(
      `İşbu rapor ve ${hasDuplicates ? 'ekleri' : 'eki'}, yukarıda belirtilen inceleme ve değerlendirmeler neticesinde hazırlanmış olup` +
        `${closingSentence(caseInfo.court)}.`,
      { indent: true }
    ),
    ...signatureParagraphs(profile, reportDate, 360, BODY_SIZE, true),
    new Paragraph({
      alignment: AlignmentType.LEFT,
      spacing: { before: 360, after: 20 },
      children: [
        new TextRun({ text: 'EK-1: ', bold: true, size: BODY_SIZE, color: TEXT_COLOR }),
        new TextRun({ text: 'Ayrıntılı Görüşme Listesi', size: BODY_SIZE, color: TEXT_COLOR })
      ]
    }),
    ...(hasDuplicates
      ? [
          new Paragraph({
            alignment: AlignmentType.LEFT,
            spacing: { after: 20 },
            children: [
              new TextRun({ text: 'EK-2: ', bold: true, size: BODY_SIZE, color: TEXT_COLOR }),
              new TextRun({ text: 'Mükerrer Kayıtlar Listesi', size: BODY_SIZE, color: TEXT_COLOR })
            ]
          })
        ]
      : [])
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
        headers: { default: reportHeader(caseInfo.fileNo) },
        footers: { default: reportFooter() },
        children
      }
    ]
  })
  return Packer.toBlob(doc)
}
