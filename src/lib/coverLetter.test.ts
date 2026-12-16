import JSZip from 'jszip'
import { describe, expect, it } from 'vitest'
import type { CaseInfo, ExpertProfile } from '../types'
import { generateCoverLetterDocx } from './coverLetter'

const profile: ExpertProfile = {
  fullName: 'Örnek Bilirkişi',
  sicilNo: '1234',
  title: 'Bilgisayar Mühendisi',
  field: '',
  institution: ''
}

const caseInfo: CaseInfo = {
  court: 'Ankara 5. Asliye Hukuk Mahkemesi',
  fileNo: '2026/123',
  plaintiff: '',
  plaintiffRep: '',
  defendant: '',
  defendantRep: '',
  caseDate: '',
  caseSubject: '',
  assignmentDate: '',
  deadline: '',
  reportDate: '2026-12-12',
  assignmentSubject: '',
  material: ''
}

function readArrayBuffer(blob: Blob): Promise<ArrayBuffer> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result as ArrayBuffer)
    reader.onerror = () => reject(reader.error)
    reader.readAsArrayBuffer(blob)
  })
}

async function docXml(blob: Blob): Promise<string> {
  const zip = await JSZip.loadAsync(await readArrayBuffer(blob))
  return (await zip.file('word/document.xml')?.async('string')) || ''
}

async function docText(blob: Blob): Promise<string> {
  const xml = await docXml(blob)
  return xml
    .replace(/<[^>]+>/g, ' ')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, '&')
    .replace(/&apos;/g, "'")
    .replace(/\s+/g, ' ')
    .trim()
}

describe('generateCoverLetterDocx', () => {
  it('mahkeme adını büyük harf ve yönelme ekiyle başlık yazar', async () => {
    const text = await docText(await generateCoverLetterDocx({ profile, caseInfo }))

    expect(text).toContain("ANKARA 5. ASLİYE HUKUK MAHKEMESİ'NE")
    expect(text).toContain('DOSYA NO: 2026/123')
  })

  it('raporu ve EK-1 listesini tek cümlede sunar', async () => {
    const text = await docText(await generateCoverLetterDocx({ profile, caseInfo }))

    expect(text).toContain(
      'Mahkemenizin yukarıda esas numarası yazılı dosyasında tarafıma tevdi edilen bilirkişilik görevi ' +
        'uyarınca hazırlanan bilirkişi raporu ile raporun ekleri olan EK-1 ayrıntılı görüşme listesi ekte ' +
        'sunulmuştur.'
    )
    expect(text).toContain('Bilgilerinize arz ederim.')
  })

  it('mükerrer listesi varsa EK-2 olarak anar', async () => {
    const text = await docText(await generateCoverLetterDocx({ profile, caseInfo, hasDuplicates: true }))

    expect(text).toContain(
      'raporun ekleri olan EK-1 ayrıntılı görüşme listesi ve EK-2 mükerrer kayıtlar listesi ekte sunulmuştur.'
    )
  })

  it('sağa hizalı tarih, ad soyad ve unvanla biter', async () => {
    const blob = await generateCoverLetterDocx({ profile, caseInfo })
    const text = await docText(blob)
    const xml = await docXml(blob)

    expect(text.trimEnd().endsWith('12.12.2026 Örnek Bilirkişi Bilgisayar Mühendisi Sicil No: 1234')).toBe(true)
    expect(xml).toMatch(/<w:jc w:val="right"\/>[^]{0,400}Örnek Bilirkişi/)
    expect(xml).toMatch(/<w:b\/>[^]{0,120}Örnek Bilirkişi/)
  })

  it('savcılık adlarında ünlü uyumuna göre yönelme eki kullanır', async () => {
    const text = await docText(
      await generateCoverLetterDocx({ profile, caseInfo: { ...caseInfo, court: 'Ankara Cumhuriyet Başsavcılığı' } })
    )

    expect(text).toContain("ANKARA CUMHURİYET BAŞSAVCILIĞI'NA")
  })

  it('mahkeme adı boşsa sayın hâkimliğe diye başlar', async () => {
    const text = await docText(await generateCoverLetterDocx({ profile, caseInfo: { ...caseInfo, court: '' } }))

    expect(text).toContain('SAYIN HÂKİMLİĞE')
  })
})
