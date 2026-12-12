import type { CommunicationRecord } from '../types'
import { DAY_LABELS, HEAT_FILLS, buildHeatmap, heatLevel } from '../lib/heatmap'
import { fmtNumber } from '../lib/util'

const HOURS = Array.from({ length: 24 }, (_, hour) => hour)

export function Heatmap(props: { records: CommunicationRecord[]; timezone: 'UTC' | 'UTC+3' }) {
  const tz = props.timezone === 'UTC+3' ? 'Europe/Istanbul' : 'UTC'
  const data = buildHeatmap(props.records, tz)

  return (
    <div style={{ marginTop: 16 }}>
      <div className="row" style={{ marginBottom: 8 }}>
        <div>
          <strong>Arama yoğunluğu</strong>
          <div className="small">
            {fmtNumber(data.total)} sesli arama · gün ve saat dağılımı
            {data.max > 0 ? ` · en yoğun saatte ${fmtNumber(data.max)} arama` : ''}
          </div>
        </div>
      </div>
      <div style={{ overflowX: 'auto' }}>
        <table className="heatmap-grid">
          <thead>
            <tr>
              <th scope="col" aria-label="Gün" />
              {HOURS.map((hour) => (
                <th key={hour} scope="col">
                  {String(hour).padStart(2, '0')}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {DAY_LABELS.map((label, day) => (
              <tr key={label}>
                <th scope="row">{label}</th>
                {HOURS.map((hour) => {
                  const value = data.counts[day][hour]
                  const level = heatLevel(value, data.max)
                  return (
                    <td
                      key={hour}
                      title={`${label} ${String(hour).padStart(2, '0')}:00 — ${fmtNumber(value)} arama`}
                      style={{
                        background: `#${HEAT_FILLS[level]}`,
                        color: level >= 3 ? '#ffffff' : 'var(--text)'
                      }}
                    >
                      {value || ''}
                    </td>
                  )
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="small" style={{ marginTop: 6 }}>
        Koyu hücre, o gün ve saatte daha çok arama yapıldığını gösterir. Saatler{' '}
        {props.timezone === 'UTC+3' ? 'Türkiye saati' : 'UTC'} ile gösterilir.
      </div>
    </div>
  )
}
