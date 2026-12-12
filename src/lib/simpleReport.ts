import { AlignmentType, Document, HeadingLevel, ImageRun, Packer, Paragraph, Table, TableCell, TableRow, TextRun, WidthType } from 'docx'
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

export async function generateSimpleReportDocx(input: SimpleReportInput): Promise<Blob> {
  const { profile, caseInfo, records, evidence, timezone, criteria, heatmapImages } = input
  const tz = timezone === 'UTC+3' ? 'Europe/Istanbul' : 'UTC'
  const summary = summarize(records)
  const groups = groupBySourceFile(records)
  const singleLine = groups.length === 1 ? groupLine(groups[0]) : ''
  const lineLabel = singleLine && singleLine !== '—' ? singleLine : ''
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
      (lineLabel ? `İnceleme, ${lineLabel} hattına ait ${fmtNumber(summary.total)} kayıt üzerinden yapılmıştır. ` : `İnceleme, dosyada yer alan ${fmtNumber(summary.total)} kayıt üzerinden yapılmıştır. `) +
      `Kayıtların tarih aralığı ${first} – ${last} olarak tespit edilmiştir.`
    ),
    h('2. İnceleme Yöntemi'),
    p(
      'Kayıtlar tarih/saat, yön, tür ve süre alanlarına göre düzenlenmiş; dosya SHA-256 özeti ile mühürlenmiştir. ' +
      'İnceleme yalnızca dosyadaki kayıtlara dayanır; konuşma veya mesaj içeriği incelenmemiştir.'
    ),
    h('3. Bulgular')
  ]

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
      [15, 9, 8, 14, 9, 9, 18, 18],
      18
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
      18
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
        [20, 16, 14, 14, 16, 20]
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
          18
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
          children: [new TextRun({ text: `${index + 1}. ${groupLine(group)}`, bold: true, size: 24 })]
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
