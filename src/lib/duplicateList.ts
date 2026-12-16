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
import { controlRows, duplicateGroups, identicalEvidenceGroups } from './importCheck'
import { formatMsisdn, operatorOf } from './operator'
import {
  BODY_SIZE,
  HEAD_FILL,
  NOTE_SIZE,
  TEXT_COLOR,
  caseDate,
  declaredRangeSentence,
  parsedDeclaredRange,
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
  anonymized?: boolean
}

const DUPLICATE_HEADERS = ['#', 'Tekrar grubu', 'Kaç kez', 'Satır', 'Tarih/Saat', 'Yön', 'Tür', 'Karşı numara', 'Süre (sn)']
const DUPLICATE_WIDTHS = fitToPage([500, 850, 800, 550, 1500, 750, 750, 1400, 850])
const DUPLICATE_HEADERS_WITH_FILE = ['#', 'Dosya', ...DUPLICATE_HEADERS.slice(1)]
const DUPLICATE_WIDTHS_WITH_FILE = fitToPage([500, 1250, 850, 800, 550, 1500, 750, 750, 1400, 850])
const SUMMARY_HEADERS = ['#', 'Dosya', 'Dosyada yazan', 'Okunan', 'Tekrarsız', 'Tekrar eden', 'Okunamayan']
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
  const { profile, caseInfo, records, evidence, timezone, operators, anonymized } = input
  const tz = timezone === 'UTC+3' ? 'Europe/Istanbul' : 'UTC'
  const tzLabel = timezone === 'UTC+3' ? 'Europe/Istanbul (UTC+3)' : 'UTC'
  const { summary, hats, skipped } = controlRows(records, evidence, { timeZone: tz })
  const hatOperators = operatorOverridesByHat(groupBySourceFile(records), operators)
  const filesByHat = new Map(groupByHat(records).map((group) => [group.number, group.files]))
  const orderedHats = orderHats(hats, filesByHat, evidence)
  const reportDate = caseDate(caseInfo.reportDate || new Date().toISOString())
  const hasDuplicates = duplicateGroups(records).length > 0
  const sameHashGroups = identicalEvidenceGroups(evidence)
  const rangeEntries = evidence.flatMap((item) => {
    const sentence = declaredRangeSentence(parsedDeclaredRange(item.declaredRange, timezone), tz)
    return sentence ? [{ name: item.name, sentence }] : []
  })
  const declaredRangeLines =
    rangeEntries.length > 1 && new Set(rangeEntries.map((entry) => entry.sentence)).size === 1
      ? [rangeEntries[0].sentence.replace(/^Dosyada /, 'Dosyalarda ')]
      : rangeEntries.map((entry) => (evidence.length > 1 ? `${entry.name}: ${entry.sentence}` : entry.sentence))
  const title = hasDuplicates
    ? 'EK-2 — BİLİRKİŞİ RAPORUNA İLİŞKİN MÜKERRER KAYITLAR LİSTESİ'
    : 'MÜKERRER KAYIT KONTROL LİSTESİ'

  const children: Array<Paragraph | ReturnType<typeof gridTable>> = [
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { after: 100 },
      children: [
        new TextRun({
          text: title,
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
    para(
      'Bu liste, dosyadaki kayıtların okunup okunmadığını ve aynı bilgileri taşıyan tekrar eden satırları gösterir. ' +
        `${hasDuplicates ? 'Raporun ekidir.' : 'Raporun eki değildir; kontrol amaçlıdır.'}`,
      { size: NOTE_SIZE, after: 120 }
    ),
    sectionTitle('DOSYA ÖZETİ'),
    gridTable(
      SUMMARY_HEADERS,
      cells(summary.map((row, index) => [String(index + 1), ...row])),
      undefined,
      true
    ),
    para(
      'Dosyada yazan: Dosyayı hazırlayan kurumun dosyaya yazdığı kayıt sayısıdır; sayı yazmıyorsa “Yazmıyor” yazar. ' +
        'Okunan: Bu dosyadan okunabilen kayıt sayısıdır. Tekrarsız: Okunan satırlardan mükerrerler çıkarıldıktan ' +
        'sonra kalan kayıt sayısıdır. Tekrar eden: Aynı bilgilerle fazladan yazılmış satır sayısıdır. ' +
        'Okunamayan: Okunamayan satır sayısıdır.',
      { size: NOTE_SIZE, after: 60 }
    ),
    ...(hasDuplicates
      ? [
          para(`Tarih ve saatler ${tzLabel} dilimine göre gösterilmiştir.`, {
            size: NOTE_SIZE,
            after: 120
          })
        ]
      : []),
    ...(declaredRangeLines.length ? [para(declaredRangeLines.join(' '), { size: NOTE_SIZE, after: 120 })] : []),
    ...(sameHashGroups.length
      ? [
          para(
            `Aynı SHA-256 özetine sahip dosyalar: ${sameHashGroups
              .map((names) => names.join(' ile '))
              .join('; ')}. Bu dosyalar aynı içeriği taşıyor olabilir; dosyalar arasında tekilleştirme yapılmamıştır.`,
            { size: NOTE_SIZE, after: 120 }
          )
        ]
      : []),
    sectionTitle('TEKRAR EDEN SATIRLAR (MÜKERRER)')
  ]

  if (orderedHats.length) {
    orderedHats.forEach((hat, index) => {
      const number = hat.msisdn === '—' ? '—' : formatMsisdn(hat.msisdn)
      const operator = hatOperators[hat.msisdn] || (hat.msisdn === '—' ? '—' : operatorOf(hat.msisdn))
      const files = hat.files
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
      const extraRows = hat.rows.length - hat.groups
      const showFile = hat.fileCount > 1
      const tableHeaders = showFile ? DUPLICATE_HEADERS_WITH_FILE : DUPLICATE_HEADERS
      const tableWidths = showFile ? DUPLICATE_WIDTHS_WITH_FILE : DUPLICATE_WIDTHS
      const tableRows = showFile
        ? hat.rows
        : hat.rows.map(([seq, _file, ...rest]) => [seq, ...rest])
      children.push(
        groupTitle(`${index + 1} — ${number} — ${operator}`),
        para(`Tekrar eden dosya${hat.fileCount > 1 ? 'lar' : ''}: ${files.join(', ')}`, {
          size: 16,
          color: HEAD_FILL,
          after: 40
        }),
        para(
          `Bu numaranın kayıtlarında aynı bilgileri taşıyan ${hat.rows.length} satır ` +
            `(${hat.groups} grup) bulunmaktadır.` +
            (extraRows > 0 ? ` Bunlardan ${extraRows} satırı fazla yazılmıştır.` : '') +
            breakdown,
          { size: NOTE_SIZE, after: 60 }
        ),
        gridTable(tableHeaders, cells(tableRows), tableWidths)
      )
    })
    children.push(
      para(
        'Aynı bilgileri taşıyan satırlar “Tekrar grubu” numarasıyla gösterilmiştir. “Kaç kez”, aynı satırın ' +
          'dosyada kaç kez yazıldığını gösterir. “#” bu listedeki sıradır; “Satır” dosyadaki satır numarasıdır. ' +
          'Bu satırların aynı olayın iki kez kaydı mı, yoksa iki ayrı kayıt mı olduğu dosyadan anlaşılamamaktadır.',
        { size: NOTE_SIZE, after: 120 }
      )
    )
  } else {
    children.push(para('Tekrar eden satır bulunmuyor.', { size: NOTE_SIZE }))
  }

  if (skipped.length) {
    children.push(
      sectionTitle('OKUNAMAYAN SATIRLAR'),
      gridTable(SKIPPED_HEADERS, cells(skipped), undefined, true),
      para('Bu satırlar okunamadığı için incelemeye dahil edilmemiştir.', { size: NOTE_SIZE, after: 120 })
    )
  }

  children.push(
    para(
      'Sınırlılık: Bu liste yalnızca dosyadaki teknik alanlara dayanmaktadır; kayıt içeriği, kimlik, kesin ' +
        'konum veya hukuki nitelendirme değerlendirilmemiştir. Kayıtların doğruluğu sunulan dosyanın ' +
        'doğruluğuna bağlıdır. Operatör bilgileri dosyada belirtildiği veya yükleme sırasında seçildiği ' +
        'şekildedir.',
      { size: NOTE_SIZE, after: 120 }
    ),
    ...signatureParagraphs(profile, reportDate, 480, BODY_SIZE, true)
  )

  const doc = new Document({
    creator: profile.fullName || 'Bilirkişi',
    title: hasDuplicates ? 'Mükerrer Kayıtlar Listesi' : 'Mükerrer Kayıt Kontrol Listesi',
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
