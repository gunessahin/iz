import { AlignmentType, Document, Packer, Paragraph, TextRun } from 'docx'
import type { CaseInfo, CommunicationRecord, EvidenceMeta, ExpertProfile } from '../types'
import {
  MARGIN_X,
  MARGIN_Y,
  fitToPage,
  gridTable,
  groupTitle,
  metaLine,
  para,
  sectionTitle,
  type GridCell
} from './detailReport'
import { groupByHat, groupBySourceFile, operatorOverridesByHat } from './group'
import { controlRows } from './importCheck'
import { formatMsisdn, operatorOf } from './operator'
import {
  BODY_SIZE,
  HEAD_FILL,
  NOTE_SIZE,
  TEXT_COLOR,
  caseDate,
  reportFooter,
  reportHeader,
  signatureParagraphs
} from './simpleReport'

export interface DuplicateListInput {
  profile: ExpertProfile
  caseInfo: CaseInfo
  records: CommunicationRecord[]
  evidence: EvidenceMeta[]
  timezone: 'UTC' | 'UTC+3'
  /** Dosya adına göre kullanıcı tarafından seçilen operatör. */
  operators?: Record<string, string>
}

const DUPLICATE_HEADERS = ['#', 'Grup', 'Grup adedi', 'Satır', 'Tarih/Saat', 'Yön', 'Tür', 'Aranan', 'Süre (sn)']
const DUPLICATE_WIDTHS = fitToPage([560, 900, 900, 600, 1500, 800, 800, 1500, 900])
const SUMMARY_HEADERS = ['#', 'Dosya', 'Tabloda bulunan', 'Okunan kayıt', 'Atlanan satır']
const SKIPPED_HEADERS = ['#', 'Dosya', 'Satır', 'Neden', 'Satır içeriği']

const cells = (rows: string[][]): GridCell[][] => rows.map((row) => row.map((text) => ({ text })))

/** Aynı hattın dosyaları dosya özetindeki sıraya göre listelenir. */
function orderHats<T extends { msisdn: string }>(
  hats: T[],
  filesByHat: Map<string, string[]>,
  evidence: EvidenceMeta[]
): T[] {
  const fileOrder = new Map<string, number>()
  evidence.forEach((item, index) => {
    fileOrder.set(item.id, index)
    fileOrder.set(item.name, index)
  })
  const rank = (hat: T): number => {
    const indexes = (filesByHat.get(hat.msisdn) || []).map((name) => fileOrder.get(name) ?? Number.MAX_SAFE_INTEGER)
    return indexes.length ? Math.min(...indexes) : Number.MAX_SAFE_INTEGER
  }
  return [...hats].sort((a, b) => rank(a) - rank(b) || a.msisdn.localeCompare(b.msisdn))
}

export async function generateDuplicateListDocx(input: DuplicateListInput): Promise<Blob> {
  const { profile, caseInfo, records, evidence, timezone, operators } = input
  const tz = timezone === 'UTC+3' ? 'Europe/Istanbul' : 'UTC'
  const { summary, hats, skipped } = controlRows(records, evidence, { timeZone: tz })
  const hatOperators = operatorOverridesByHat(groupBySourceFile(records), operators)
  const filesByHat = new Map(groupByHat(records).map((group) => [group.number, group.files]))
  const orderedHats = orderHats(hats, filesByHat, evidence)
  const reportDate = caseDate(caseInfo.reportDate || new Date().toISOString())

  const children: Array<Paragraph | ReturnType<typeof gridTable>> = [
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { after: 100 },
      children: [
        new TextRun({
          text: 'EK-2 — BİLİRKİŞİ RAPORUNA İLİŞKİN MÜKERRER KAYITLAR LİSTESİ',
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
      'Bu liste, dosyadaki satırların okunup okunmadığını ve birebir tekrar eden satırları göstermek için ' +
        'düzenlenmiştir. Raporun ekidir.',
      { size: NOTE_SIZE, after: 120 }
    ),
    ...evidence
      .filter((item) => item.sha256)
      .map((item) => para(`SHA-256 — ${item.name}: ${item.sha256}`, { size: NOTE_SIZE, after: 40 })),
    sectionTitle('DOSYA ÖZETİ'),
    gridTable(
      SUMMARY_HEADERS,
      cells(summary.map((row, index) => [String(index + 1), ...row])),
      undefined,
      true
    ),
    para(
      'Tabloda bulunan, dosyadaki veri satırı sayısıdır. Okunan kayıt, bu satırlardan çözümlenip kayda ' +
        'dönüşen satır sayısıdır. Atlanan satır, okunamayan satır sayısıdır.',
      { size: NOTE_SIZE, after: 120 }
    ),
    sectionTitle('MÜKERRER KAYITLAR')
  ]

  if (orderedHats.length) {
    orderedHats.forEach((hat, index) => {
      const number = hat.msisdn === '—' ? '—' : formatMsisdn(hat.msisdn)
      const operator = hatOperators[hat.msisdn] || (hat.msisdn === '—' ? '—' : operatorOf(hat.msisdn))
      const files = filesByHat.get(hat.msisdn) || []
      const parts = [
        hat.voice > 0 ? `${hat.voice} satırı arama` : '',
        hat.sms > 0 ? `${hat.sms} satırı SMS` : '',
        hat.data > 0 ? `${hat.data} satırı veri` : '',
        hat.other > 0 ? `${hat.other} satırı diğer` : ''
      ].filter(Boolean)
      const breakdown =
        parts.length === 1
          ? ` Tamamı ${parts[0].replace(/^\d+ satırı /, '')} kaydıdır.`
          : parts.length > 1
            ? ` Bunların ${parts.join(', ')} kaydıdır.`
            : ''
      children.push(
        groupTitle(`${index + 1}— ${number} — ${operator}`),
        para(`Dosya${files.length > 1 ? 'lar' : ''}: ${files.join(', ')}`, {
          size: 16,
          color: HEAD_FILL,
          after: 40
        }),
        para(
          `Bu numaranın kayıtlarında tüm alanları birebir aynı olan ${hat.rows.length} satır ` +
            `(${hat.groups} grup) bulunmaktadır.${breakdown}`,
          { size: NOTE_SIZE, after: 60 }
        ),
        gridTable(DUPLICATE_HEADERS, cells(hat.rows), DUPLICATE_WIDTHS)
      )
    })
    children.push(
      para(
        'Aynı numaranın kayıtlarında tarih, saat, süre ve numaralarla birebir aynı olan satırlar “Tekrar” ' +
          'numarasıyla gruplandırılmıştır. Satır, dosyadaki satır numarasıdır. Bu satırların aynı olayın iki kez ' +
          'kaydı mı, yoksa iki ayrı kayıt mı olduğu dosya içeriğinden tespit edilememektedir.',
        { size: NOTE_SIZE, after: 120 }
      )
    )
  } else {
    children.push(para('Birebir tekrar eden satır bulunmuyor.', { size: NOTE_SIZE }))
  }

  if (skipped.length) {
    children.push(
      sectionTitle('ATLANAN SATIRLAR'),
      gridTable(SKIPPED_HEADERS, cells(skipped), undefined, true),
      para('Bu satırlar okunamadığı için incelemeye dahil edilmemiştir.', { size: NOTE_SIZE, after: 120 })
    )
  }

  children.push(...signatureParagraphs(profile, reportDate, 480))

  const doc = new Document({
    creator: profile.fullName || 'Bilirkişi',
    title: 'Mükerrer Kayıt Listesi',
    description: 'Bilirkişi raporuna ilişkin mükerrer kayıt listesi',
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
