import { AlignmentType, Document, HeadingLevel, LineRuleType, Packer, Paragraph, TextRun } from 'docx'
import type { CaseInfo, CommunicationRecord, EvidenceMeta, ExpertProfile } from '../types'
import { controlRows } from './importCheck'
import { caseDate, reportFooter, table } from './simpleReport'

export interface ControlReportInput {
  profile: ExpertProfile
  caseInfo: CaseInfo
  records: CommunicationRecord[]
  evidence: EvidenceMeta[]
  timezone: 'UTC' | 'UTC+3'
}

const NOTE_SIZE = 18

function heading(text: string): Paragraph {
  return new Paragraph({
    heading: HeadingLevel.HEADING_1,
    spacing: { before: 240, after: 80 },
    children: [
      new TextRun({ text: text.toLocaleUpperCase('tr'), bold: true, size: 22, color: '000000' })
    ]
  })
}

function para(text: string, opts: { italic?: boolean; after?: number } = {}): Paragraph {
  return new Paragraph({
    alignment: AlignmentType.BOTH,
    spacing: { after: opts.after ?? 120, line: 276, lineRule: LineRuleType.AUTO },
    children: [new TextRun({ text, size: NOTE_SIZE, italics: opts.italic, color: '000000' })]
  })
}

export async function generateControlReportDocx(input: ControlReportInput): Promise<Blob> {
  const { profile, caseInfo, records, evidence, timezone } = input
  const tz = timezone === 'UTC+3' ? 'Europe/Istanbul' : 'UTC'
  const { summary, duplicates, skipped } = controlRows(records, evidence, { timeZone: tz })

  const children: Array<Paragraph | ReturnType<typeof table>> = [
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
      children: [new TextRun({ text: 'KONTROL LİSTESİ', bold: true, size: 24, color: '000000' })]
    }),
    table(
      [],
      [
        ['DOSYA NO', caseInfo.fileNo || '—'],
        ['BİLİRKİŞİ', `${profile.fullName || '—'}${profile.title ? ` — ${profile.title}` : ''}`],
        ['RAPOR TARİHİ', caseDate(caseInfo.reportDate)]
      ],
      { header: false, labelBold: true, widths: [30, 70] }
    ),
    para(
      'Bu liste, dosyadaki satırların okunup okunmadığını ve birebir tekrar eden satırları göstermek için ' +
        'düzenlenmiştir. Raporun eki değildir; inceleme sırasında kontrol amacıyla kullanılır.',
      { after: 160 }
    ),
    heading('Dosya Özeti'),
    table(
      ['Dosya', 'Bildirilen kayıt', 'Tabloda bulunan', 'Okunan kayıt', 'Atlanan satır', 'Eksik'],
      summary,
      { numbered: true }
    ),
    para('Okunan kayıt, dosyadan aktarılan satır sayısıdır; eksik, bildirilen sayı ile okunan arasındaki farktır.', {
      italic: true,
      after: 160
    }),
    heading('Mükerrer Kayıtlar')
  ]

  if (duplicates.length) {
    children.push(
      table(
        ['Grup', 'Grup adedi', 'Dosya', 'Tarih/Saat', 'Yön', 'Tür', 'Arayan', 'Aranan', 'Süre (sn)'],
        duplicates
      ),
      para(
        'Aynı dosyada tarih, saat, süre ve numaralarla birebir aynı olan satırlar “Tekrar” numarasıyla ' +
          'gruplandırılmıştır. Bu satırların aynı olayın iki kez kaydı mı, yoksa iki ayrı kayıt mı olduğu ' +
          'dosya içeriğinden tespit edilememektedir.',
        { italic: true, after: 160 }
      )
    )
  } else {
    children.push(para('Birebir tekrar eden satır bulunmuyor.'))
  }

  children.push(heading('Atlanan Satırlar'))

  if (skipped.length) {
    children.push(
      table(['Dosya', 'Satır', 'Neden', 'Satır içeriği'], skipped),
      para('Bu satırlar okunamadığı için incelemeye dahil edilmemiştir.', { italic: true, after: 160 })
    )
  } else {
    children.push(para('Okunamayan satır bulunmuyor.'))
  }

  children.push(
    para(
      'Bu liste yalnızca dosyadaki teknik alanlara dayanmaktadır; kayıt içeriği, kimlik veya hukuki ' +
        'nitelendirme değerlendirilmemiştir.',
      { italic: true }
    )
  )

  const doc = new Document({
    styles: { default: { document: { run: { font: 'Times New Roman', size: 22 } } } },
    sections: [
      {
        properties: {
          page: {
            margin: { top: 900, right: 850, bottom: 900, left: 850 }
          }
        },
        footers: { default: reportFooter() },
        children
      }
    ]
  })

  return Packer.toBlob(doc)
}
