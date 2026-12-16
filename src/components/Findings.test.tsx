import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import type { CaseInfo, CommunicationRecord, ExpertProfile } from '../types'
import { DEFAULT_CRITERIA } from '../lib/criteria'
import { Findings } from './Findings'

const PROFILE: ExpertProfile = { fullName: 'A', sicilNo: '', title: '', field: '', institution: '' }
const CASE_INFO = { court: '', fileNo: '', plaintiff: '', plaintiffRep: '', defendant: '', defendantRep: '', caseDate: '', caseSubject: '', assignmentDate: '', deadline: '', reportDate: '', assignmentSubject: '', material: '' } as CaseInfo

function rec(part: Partial<CommunicationRecord> & { start: string }): CommunicationRecord {
  return {
    id: part.start + (part.counterpart || '') + (part.sourceFile || ''),
    msisdn: '05321234567',
    counterpart: '05551112233',
    direction: 'MO',
    type: 'VOICE',
    durationSec: 0,
    cellId: '',
    lac: '',
    mcc: '286',
    mnc: '01',
    imei: '',
    imsi: '',
    ip: '',
    port: '',
    roaming: false,
    sourceRow: 1,
    ...part
  }
}

const records = [
  rec({ start: '2026-12-01T09:00:00.000Z', durationSec: 60, sourceFile: 'a.xlsx' }),
  rec({ start: '2026-12-01T21:30:00.000Z', durationSec: 240, sourceFile: 'a.xlsx' }),
  rec({ start: '2026-12-01T10:00:00.000Z', counterpart: '05551112244', durationSec: 30, sourceFile: 'a.xlsx' }),
  rec({ start: '2026-12-02T10:00:00.000Z', msisdn: '05421234567', type: 'SMS', sourceFile: 'b.xlsx' })
]

function renderFindings(overrides: { operators?: Record<string, string>; records?: CommunicationRecord[] } = {}) {
  const setOperator = vi.fn()
  render(
    <Findings
      profile={PROFILE}
      caseInfo={CASE_INFO}
      records={overrides.records || records}
      evidence={[]}
      criteria={DEFAULT_CRITERIA}
      timezone="UTC+3"
      operators={overrides.operators || {}}
      setOperator={setOperator}
      onBack={() => {}}
    />
  )
  return { setOperator }
}

describe('Findings rapor indirme alanı', () => {
  it('rapor ve ekleri sırayla indirme düğmeleri olarak sunar', () => {
    renderFindings()
    expect(screen.getByText('Rapor ve ekleri indir')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Anonim raporu ve eklerini indir (ZIP)' })).toBeTruthy()
    const labels = screen.getAllByRole('button')
      .map((button) => button.textContent?.trim())
      .filter((label) => label?.endsWith('(DOCX)'))
    expect(labels).toEqual([
      'Raporu indir (DOCX)',
      'Ayrıntılı listeyi indir (DOCX)',
      'Mükerrer kayıt listesini indir (DOCX)',
      'Üstyazıyı indir (DOCX)'
    ])
  })
})

describe('Findings', () => {
  it('her dosya için sekme ve tüm kayıt listesini gösterir', () => {
    renderFindings()

    expect(screen.getByRole('tab', { name: '1. 0532 123 45 67 — Turkcell' })).toBeTruthy()
    expect(screen.getByRole('tab', { name: '2. 0542 123 45 67 — Vodafone' })).toBeTruthy()
    expect(screen.getByText('Kaynak dosya: a.xlsx')).toBeTruthy()
    expect(screen.getByRole('tab', { name: 'Tüm kayıtlar' }).getAttribute('aria-selected')).toBe('true')
    expect(screen.getByText(/3 \/ 3 kayıt gösteriliyor/)).toBeTruthy()
    expect(screen.getByText('Genel özet')).toBeTruthy()
  })

  it('aynı dosyadaki hatları ayrı sekmelerde gösterir', () => {
    renderFindings({
      records: [
        rec({ start: '2026-12-01T09:00:00.000Z', msisdn: '05321234567', sourceFile: 'a.xlsx' }),
        rec({ start: '2026-12-01T10:00:00.000Z', msisdn: '05421234567', sourceFile: 'a.xlsx' })
      ]
    })

    expect(screen.getByRole('tab', { name: '1. 0532 123 45 67 — Turkcell' })).toBeTruthy()
    expect(screen.getByRole('tab', { name: '2. 0542 123 45 67 — Vodafone' })).toBeTruthy()
    expect(screen.getByText('1 dosya · 2 hat · 2 kayıt')).toBeTruthy()
    expect(screen.getByText('Kaynak dosya: a.xlsx')).toBeTruthy()

    fireEvent.click(screen.getByRole('tab', { name: '2. 0542 123 45 67 — Vodafone' }))
    expect(screen.getByText(/1 \/ 1 kayıt gösteriliyor/)).toBeTruthy()
  })

  it('genel özette aynı hattı iki dosyada tek hat olarak sayar', () => {
    renderFindings({
      records: [
        rec({ start: '2026-12-01T09:00:00.000Z', msisdn: '05321234567', sourceFile: 'a.xlsx' }),
        rec({ start: '2026-12-02T09:00:00.000Z', msisdn: '05321234567', sourceFile: 'b.xlsx' })
      ]
    })

    expect(screen.getByText('2 dosya · 1 hat · 2 kayıt')).toBeTruthy()
  })

  it('hat kartında dosyanın kayıt sayılarını tablo olarak gösterir', () => {
    renderFindings()

    const headers = screen.getAllByRole('columnheader').map((cell) => cell.textContent)
    expect(headers).toContain('Toplam kayıt')
    expect(headers).toContain('Uzun (> 100 sn)')

    const row = screen.getByRole('columnheader', { name: 'Uzun (> 100 sn)' }).closest('table')!
      .querySelectorAll('tbody tr')[0]
    expect([...row.querySelectorAll('td')].map((cell) => cell.textContent)).toEqual([
      '1', '3', '3', '0', '0', '0', '1 / 0', '1'
    ])
  })

  it('dosya sekmesi değişince o hattın kayıtlarını gösterir', () => {
    renderFindings()
    fireEvent.click(screen.getByRole('tab', { name: '2. 0542 123 45 67 — Vodafone' }))

    expect(screen.getByText('Kaynak dosya: b.xlsx')).toBeTruthy()
    expect(screen.getByText(/1 \/ 1 kayıt gösteriliyor/)).toBeTruthy()
  })

  it('analiz sekmelerini sırayla açar', () => {
    renderFindings()

    fireEvent.click(screen.getByRole('tab', { name: 'Isı haritası' }))
    expect(screen.getByText('Arama yoğunluğu')).toBeTruthy()

    fireEvent.click(screen.getByRole('tab', { name: 'En çok görüşülen 5 numara' }))
    expect(screen.getAllByText('0555 111 22 33').length).toBeGreaterThan(0)

    fireEvent.click(screen.getByRole('tab', { name: 'Gece iletişimi' }))
    expect(screen.getByText('Bu numaraların gece iletişimi')).toBeTruthy()
    expect(screen.getByText(/En çok görüşülen 5 numara bu listeye dahil edilmedi/)).toBeTruthy()
    expect(screen.queryByRole('tab', { name: /En uzun/ })).toBeNull()
  })

  it('5 numara listesinde tarih, saat, aralık, gece ve uzun sütunlarını gösterir', () => {
    const { container } = render(
      <Findings
        profile={PROFILE}
        caseInfo={CASE_INFO}
        records={records}
      evidence={[]}
        criteria={DEFAULT_CRITERIA}
        timezone="UTC+3"
        operators={{}}
        setOperator={() => {}}
        onBack={() => {}}
      />
    )
    fireEvent.click(screen.getByRole('tab', { name: 'Bu 5 numaranın görüşmeleri' }))

    const table = [...container.querySelectorAll('table.data')].find((node) =>
      (node.textContent || '').includes('Görüşme aralığı')
    )
    const headers = [...(table?.querySelectorAll('th') || [])].map((th) => th.textContent)
    expect(table?.querySelectorAll('tr.group-row')).toHaveLength(2)
    expect(table?.textContent).toContain('05551112233 · 2 görüşme')
    expect(headers).toEqual(['Numara', 'Tür', 'Tarih', 'Saat', 'Süre (sn)', 'Görüşme aralığı', 'Gece', 'Uzun'])
    expect(container.querySelectorAll('td .cell-night').length).toBe(2)
    expect(container.querySelectorAll('td .cell-long').length).toBe(2)
    expect(screen.getAllByText('Evet')).toHaveLength(2)
    expect(table?.textContent).toContain('02.12.2026 00:30:00 – 00:34:00')
    expect(table?.textContent).toContain('240')
    expect(table?.textContent).toContain('02.12.2026')
  })

  it('gece sekmesinde en çok görüşülen 5 numarayı dışarıda bırakır', () => {
    const many = Array.from({ length: 18 }, (_, index) => {
      const hour = String(22 + (index % 2)).padStart(2, '0')
      return rec({
        start: `2026-12-0${(index % 5) + 1}T${hour}:30:00.000Z`,
        counterpart: `0555000${String(index).padStart(4, '0')}`,
        durationSec: 60 + index,
        sourceFile: 'c.xlsx'
      })
    })
    const { container } = render(
      <Findings
        profile={PROFILE}
        caseInfo={CASE_INFO}
        records={many}
      evidence={[]}
        criteria={DEFAULT_CRITERIA}
        timezone="UTC+3"
        operators={{}}
        setOperator={() => {}}
        onBack={() => {}}
      />
    )
    fireEvent.click(screen.getByRole('tab', { name: 'Gece iletişimi' }))

    const tables = [...container.querySelectorAll('table.data')].filter((table) =>
      table.textContent?.includes('Numara')
    )
    expect(tables[0].querySelectorAll('tbody tr')).toHaveLength(10)
    expect(tables[0].textContent).not.toContain('0555 000 01 7')
    expect(screen.getByText(/13 numaradan ilk 10 tanesi gösteriliyor/)).toBeTruthy()
    expect(tables[1].querySelectorAll('tr.group-row')).toHaveLength(10)
    expect(tables[1].querySelectorAll('th')).toHaveLength(8)

    fireEvent.click(screen.getByRole('button', { name: 'Daha fazla numara göster' }))
    const after = [...container.querySelectorAll('table.data')].filter((table) =>
      table.textContent?.includes('Numara')
    )
    expect(after[1].querySelectorAll('tr.group-row')).toHaveLength(13)
  })

  it('operatör seçimini bildirir ve seçilen operatörü başlıkta gösterir', () => {
    const { setOperator } = renderFindings()

    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'Vodafone' } })
    expect(setOperator).toHaveBeenCalledWith('a.xlsx', 'Vodafone')
  })

  it('dosya yokken yönlendirme gösterir', () => {
    render(
      <Findings
        profile={PROFILE}
        caseInfo={CASE_INFO}
        records={[]}
      evidence={[]}
        criteria={DEFAULT_CRITERIA}
        timezone="UTC"
        operators={{}}
        setOperator={() => {}}
        onBack={() => {}}
      />
    )

    expect(screen.getByText(/Henüz dosya yok/)).toBeTruthy()
  })
})
