import { AlignmentType, Document, HeadingLevel, Packer, Paragraph, Table, TableCell, TableLayoutType, TableRow, TextRun, WidthType } from 'docx'
import type { CaseInfo, EvidenceMeta, ExpertProfile, CommunicationRecord } from '../types'
import { summarize } from './analyze'
import {
  LONGEST_CALL_COUNT,
  NIGHT_TOP_COUNT,
  fmtHour,
  longestCallRows,
  topCounterpartRows,
  topNightRows,
  type CounterpartRow,
  type ReportCriteria
} from './criteria'
import { DAY_LABELS, HEAT_FILLS, buildHeatmap, heatLevel, type HeatmapData } from './heatmap'
import { fmtDateTime, fmtDuration, fmtNumber } from './util'

export interface SimpleReportInput {
  profile: ExpertProfile
  caseInfo: CaseInfo
  records: CommunicationRecord[]
  evidence: EvidenceMeta[]
  timezone: 'UTC' | 'UTC+3'
  criteria: ReportCriteria
}

function h(text: string): Paragraph {
  return new Paragraph({ text, heading: HeadingLevel.HEADING_1, spacing: { before: 240, after: 100 } })
}

function p(text: string, opts: { bold?: boolean; italic?: boolean } = {}): Paragraph {
  return new Paragraph({
    spacing: { after: 100, line: 276 },
    children: [new TextRun({ text, bold: opts.bold, italics: opts.italic })]
  })
}

function bullet(text: string): Paragraph {
  return new Paragraph({ text, bullet: { level: 0 }, spacing: { after: 50, line: 276 } })
}

function cell(text: string, opts: { bold?: boolean; width?: number; shade?: string; size?: number } = {}): TableCell {
  return new TableCell({
    width: opts.width ? { size: opts.width, type: WidthType.PERCENTAGE } : undefined,
    shading: opts.shade ? { fill: opts.shade } : undefined,
    children: [new Paragraph({ children: [new TextRun({ text, bold: opts.bold, size: opts.size ?? 20 })] })]
  })
}

function table(headers: string[], rows: string[][], widths?: number[], size?: number): Table {
  return new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    rows: [
      new TableRow({
        tableHeader: true,
        children: headers.map((header, i) => cell(header, { bold: true, width: widths?.[i], shade: 'E8EEF6', size }))
      }),
      ...rows.map((row) => new TableRow({ children: row.map((value, i) => cell(value, { width: widths?.[i], size })) }))
    ]
  })
}

function heatmapTable(data: HeatmapData): Table {
  const hourWidth = 92 / 24
  const heatCell = (text: string, level: number): TableCell =>
    new TableCell({
      width: { size: hourWidth, type: WidthType.PERCENTAGE },
      shading: { fill: HEAT_FILLS[level] },
      children: [
        new Paragraph({
          alignment: AlignmentType.CENTER,
          children: [new TextRun({ text, size: 12, color: level >= 3 ? 'FFFFFF' : '1B2430' })]
        })
      ]
    })

  return new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    layout: TableLayoutType.FIXED,
    margins: { left: 20, right: 20, top: 0, bottom: 0 },
    rows: [
      new TableRow({
        tableHeader: true,
        children: [
          cell('Gün', { bold: true, width: 8, shade: 'E8EEF6', size: 12 }),
          ...Array.from({ length: 24 }, (_, hour) =>
            cell(String(hour).padStart(2, '0'), { bold: true, width: hourWidth, shade: 'E8EEF6', size: 12 })
          )
        ]
      }),
      ...DAY_LABELS.map(
        (label, day) =>
          new TableRow({
            children: [
              cell(label, { bold: true, width: 8, size: 12 }),
              ...data.counts[day].map((value) => heatCell(value ? fmtNumber(value) : '–', heatLevel(value, data.max)))
            ]
          })
      )
    ]
  })
}

export async function generateSimpleReportDocx(input: SimpleReportInput): Promise<Blob> {
  const { profile, caseInfo, records, evidence, timezone, criteria } = input
  const tz = timezone === 'UTC+3' ? 'Europe/Istanbul' : 'UTC'
  const summary = summarize(records)
  const first = summary.first ? fmtDateTime(summary.first, tz) : '—'
  const last = summary.last ? fmtDateTime(summary.last, tz) : '—'

  const children: Array<Paragraph | Table> = [
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { after: 60 },
      children: [new TextRun({ text: 'TEKNİK İNCELEME RAPORU', bold: true, size: 32 })]
    }),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { after: 220 },
      children: [new TextRun({ text: 'Dosya kapsamında yapılan teknik inceleme', size: 22 })]
    }),
    table(
      ['Dosya no', 'Taraflar', 'Bilirkişi', 'Rapor tarihi'],
      [[
        caseInfo.fileNo || '—',
        caseInfo.parties || '—',
        `${profile.fullName || '—'} · Sicil ${profile.sicilNo || '—'}`,
        fmtDateTime(new Date().toISOString(), tz)
      ]],
      [22, 30, 30, 18]
    ),
    h('1. Konu ve Kapsam'),
    p(caseInfo.subject || 'Dosya kapsamında sunulan kayıtların teknik incelemesi.'),
    p(
      `İnceleme, dosyada yer alan ${fmtNumber(summary.total)} kayıt üzerinden yapılmıştır. ` +
      `Kayıtların tarih aralığı ${first} – ${last} olarak tespit edilmiştir.`
    ),
    h('2. İnceleme Yöntemi'),
    p(
      'Kayıtlar tarih/saat, yön, tür ve süre alanlarına göre düzenlenmiş; dosya SHA-256 özeti ile mühürlenmiştir. ' +
      'İnceleme yalnızca dosyadaki kayıtlara dayanır; konuşma veya mesaj içeriği incelenmemiştir.'
    ),
    h('3. Bulgular'),
    table(
      ['Bulgu', 'Değer'],
      [
        ['İncelenen kayıt sayısı', fmtNumber(summary.total)],
        ['İnceleme aralığı', `${first} – ${last}`],
        ['Toplam görüşme süresi', fmtDuration(summary.totalDuration)],
        ['Sesli / SMS / Veri', `${fmtNumber(summary.voice)} / ${fmtNumber(summary.sms)} / ${fmtNumber(summary.data)}`],
        ['Giden / Gelen', `${fmtNumber(summary.mo)} / ${fmtNumber(summary.mt)}`],
        ['Hat sayısı / karşı taraf sayısı', `${fmtNumber(summary.uniqueHats)} / ${fmtNumber(summary.uniqueCounterparts)}`]
      ],
      [62, 38]
    )
  ]

  const counterpartTable = (rows: CounterpartRow[]) =>
    table(
      ['Numara', 'Arama', 'SMS', 'Toplam süre', 'Gece', 'Uzun', 'İlk görüşme', 'Son görüşme'],
      rows.map((item) => [
        item.number,
        fmtNumber(item.callCount),
        fmtNumber(item.smsCount),
        fmtDuration(item.totalDuration),
        fmtNumber(item.nightCount),
        fmtNumber(item.longCount),
        fmtDateTime(item.first, tz),
        fmtDateTime(item.last, tz)
      ]),
      [15, 8, 7, 12, 8, 8, 21, 21],
      18
    )

  const counterpartRows = topCounterpartRows(records, criteria, tz)
  if (counterpartRows.length) {
    children.push(
      new Paragraph({ spacing: { before: 160, after: 60 }, children: [new TextRun({ text: 'Rapor ölçütlerine göre numara özeti', bold: true })] }),
      p(
        `Ölçütler: en sık görüşülen ${fmtNumber(criteria.topCount)} numara · gece ${fmtHour(criteria.nightStart)}–${fmtHour(criteria.nightEnd)} · ` +
        `uzun görüşme eşiği ${fmtDuration(criteria.longCallSec)} ve üzeri.`,
        { italic: true }
      ),
      counterpartTable(counterpartRows)
    )
  }

  const nightRows = topNightRows(records, criteria, tz)
  if (nightRows.length) {
    children.push(
      new Paragraph({ spacing: { before: 200, after: 60 }, children: [new TextRun({ text: 'Gece görüşmesi en çok olan numaralar', bold: true })] }),
      p(
        `Gece ${fmtHour(criteria.nightStart)}–${fmtHour(criteria.nightEnd)} aralığındaki arama ve SMS toplamına göre ` +
        `sıralanan numaralar (en fazla ${fmtNumber(NIGHT_TOP_COUNT)}; ilk tablodaki numaralar hariç).`,
        { italic: true }
      ),
      counterpartTable(nightRows)
    )
  }

  const longestRows = longestCallRows(records)
  if (longestRows.length) {
    children.push(
      new Paragraph({ spacing: { before: 200, after: 60 }, children: [new TextRun({ text: 'En uzun süren görüşmeler', bold: true })] }),
      p(`Görüşme süresine göre en uzun ${fmtNumber(Math.min(LONGEST_CALL_COUNT, longestRows.length))} sesli arama.`, { italic: true }),
      table(
        ['Numara', 'Başlangıç zamanı', 'Süre'],
        longestRows.map((item) => [item.number, fmtDateTime(item.start, tz), fmtDuration(item.durationSec)]),
        [30, 42, 28],
        18
      )
    )
  }

  const heat = buildHeatmap(records, tz)
  if (heat.total > 0) {
    children.push(
      new Paragraph({ spacing: { before: 200, after: 60 }, children: [new TextRun({ text: 'Arama yoğunluğu (gün × saat)', bold: true })] }),
      p(
        `Sesli aramaların gün ve saate göre dağılımı (toplam ${fmtNumber(heat.total)} arama; en yoğun hücrede ${fmtNumber(heat.max)} arama). ` +
        'Koyu hücreler yoğunluğun yüksek olduğu gün ve saatleri, "–" işareti arama olmayan saatleri gösterir.',
        { italic: true }
      ),
      heatmapTable(heat)
    )
  }

  children.push(
    h('4. Sonuç'),
    p(
      `Kayıtlar, ${first} – ${last} aralığında toplam ${fmtNumber(summary.total)} kayıt içermektedir. ` +
      `Bu kayıtların ${fmtNumber(summary.voice)} adedi sesli görüşme, ${fmtNumber(summary.sms)} adedi SMS, ` +
      `${fmtNumber(summary.data)} adedi veri oturumudur. Toplam görüşme süresi ${fmtDuration(summary.totalDuration)} olarak hesaplanmıştır.`,
      { bold: true }
    ),
    p('Bu bulgular yalnızca dosyadaki kayıtlara dayanır; içerik, kimlik veya hukuki nitelendirme hakkında sonuç içermez.'),
    h('5. Sınırlılıklar'),
    bullet('Kayıtların içeriği incelenmemiştir; yalnızca dosyadaki teknik alanlar değerlendirilmiştir.'),
    bullet('Kayıtların doğruluğu dosyaya ve seçilen saat dilimine bağlıdır.'),
    bullet('Konum veya cihaz bilgisi dosyada yoksa bu yönde değerlendirme yapılmamıştır.'),
    bullet('Rapor bilirkişi tarafından gözden geçirilip imzalanmalıdır.')
  )

  if (evidence.length) {
    children.push(
      h('6. Delil Özeti'),
      table(
        ['Dosya', 'SHA-256', 'İçe aktarma'],
        evidence.map((item) => [item.name, item.sha256, fmtDateTime(item.importedAt, tz)]),
        [30, 45, 25]
      )
    )
  }

  children.push(
    new Paragraph({
      spacing: { before: 320 },
      children: [new TextRun({ text: `${profile.fullName || ''}${profile.title ? ` · ${profile.title}` : ''}`, bold: true })]
    }),
    new Paragraph({ children: [new TextRun({ text: `Sicil no: ${profile.sicilNo || '—'}` })] })
  )

  const doc = new Document({
    creator: profile.fullName || 'Bilirkişi',
    title: 'Teknik İnceleme Raporu',
    description: 'Dosya kapsamında teknik inceleme',
    sections: [{ children }]
  })
  return Packer.toBlob(doc)
}
