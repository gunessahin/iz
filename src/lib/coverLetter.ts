import { AlignmentType, Document, LineRuleType, Packer, Paragraph, TextRun } from 'docx'
import type { CaseInfo, ExpertProfile } from '../types'
import { BODY_SIZE, LINE_SPACING, TEXT_COLOR, caseDate } from './simpleReport'

export interface CoverLetterInput {
  profile: ExpertProfile
  caseInfo: CaseInfo
  /** Mükerrer kayıt listesi de eklenmişse üstyazıda EK-2 olarak anılır. */
  hasDuplicates?: boolean
}

const MARGIN = 1134

/** Mahkeme adını dilekçe başlığına çevirir: "Ankara 5. Asliye Hukuk Mahkemesi" → "ANKARA 5. ASLİYE HUKUK MAHKEMESİ'NE". */
function addressee(court: string): string {
  const name = court.trim()
  if (!name) return 'SAYIN HÂKİMLİĞE'
  const vowels = name.toLocaleLowerCase('tr').match(/[aıouüöei]/g)
  const suffix = vowels && /[aıou]/.test(vowels[vowels.length - 1]) ? "'NA" : "'NE"
  return `${name.toLocaleUpperCase('tr')}${suffix}`
}

export async function generateCoverLetterDocx(input: CoverLetterInput): Promise<Blob> {
  const { profile, caseInfo, hasDuplicates } = input
  const reportDate = caseDate(caseInfo.reportDate || new Date().toISOString())

  const doc = new Document({
    creator: profile.fullName || 'Bilirkişi',
    title: 'Üstyazı',
    styles: {
      default: {
        document: { run: { font: 'Times New Roman', size: BODY_SIZE, color: TEXT_COLOR } }
      }
    },
    sections: [
      {
        properties: { page: { margin: { top: MARGIN, right: MARGIN, bottom: MARGIN, left: MARGIN } } },
        children: [
          new Paragraph({
            alignment: AlignmentType.CENTER,
            spacing: { after: 480 },
            children: [new TextRun({ text: addressee(caseInfo.court), bold: true })]
          }),
          new Paragraph({
            spacing: { after: 360 },
            children: [
              new TextRun({ text: 'DOSYA NO: ', bold: true }),
              new TextRun({ text: caseInfo.fileNo || '—' })
            ]
          }),
          new Paragraph({
            alignment: AlignmentType.JUSTIFIED,
            indent: { firstLine: 709 },
            spacing: { after: 240, line: LINE_SPACING, lineRule: LineRuleType.AUTO },
            children: [
              new TextRun({
                text:
                  'Mahkemenizin yukarıda esas numarası yazılı dosyasında tarafıma tevdi edilen bilirkişilik ' +
                  'görevi uyarınca hazırlanan bilirkişi raporu ile raporun ekleri ' +
                  (hasDuplicates
                    ? 'olan EK-1 ayrıntılı görüşme listesi ve EK-2 mükerrer kayıtlar listesi ekte sunulmuştur.'
                    : 'olan EK-1 ayrıntılı görüşme listesi ekte sunulmuştur.')
              })
            ]
          }),
          new Paragraph({
            alignment: AlignmentType.JUSTIFIED,
            indent: { firstLine: 709 },
            spacing: { after: 480, line: LINE_SPACING, lineRule: LineRuleType.AUTO },
            children: [new TextRun({ text: 'Bilgilerinize arz ederim.' })]
          }),
          new Paragraph({
            alignment: AlignmentType.RIGHT,
            spacing: { after: 60 },
            children: [new TextRun({ text: reportDate })]
          }),
          new Paragraph({
            alignment: AlignmentType.RIGHT,
            spacing: { after: 20 },
            children: [new TextRun({ text: profile.fullName || '—', bold: true })]
          }),
          new Paragraph({
            alignment: AlignmentType.RIGHT,
            spacing: { after: 20 },
            children: [new TextRun({ text: profile.title || '—' })]
          })
        ]
      }
    ]
  })

  return Packer.toBlob(doc)
}
