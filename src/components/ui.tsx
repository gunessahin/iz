import type { ReactNode } from 'react'

export function Card(props: {
  title?: string
  hint?: string
  actions?: ReactNode
  children: ReactNode
  className?: string
  tight?: boolean
}) {
  return (
    <section className={`card${props.tight ? ' tight' : ''}${props.className ? ' ' + props.className : ''}`}>
      {(props.title || props.actions) && (
        <div className="row" style={{ marginBottom: props.hint ? 2 : 12 }}>
          <div style={{ minWidth: 0 }}>
            {props.title && <h2>{props.title}</h2>}
            {props.hint && <p className="hint" style={{ margin: '4px 0 0' }}>{props.hint}</p>}
          </div>
          <div className="spacer" />
          {props.actions}
        </div>
      )}
      {props.children}
    </section>
  )
}

export function Field(props: { label: string; help?: string; children: ReactNode }) {
  return (
    <label className="field">
      <span className="field-label">{props.label}</span>
      {props.children}
      {props.help && <span className="help">{props.help}</span>}
    </label>
  )
}

export function Stat(props: { label: string; value: string; foot?: string }) {
  return (
    <div className="stat">
      <span className="label">{props.label}</span>
      <span className="value">{props.value}</span>
      {props.foot && <span className="foot">{props.foot}</span>}
    </div>
  )
}

export function Badge(props: { kind?: 'ok' | 'warn' | 'danger' | ''; children: ReactNode }) {
  return <span className={`badge ${props.kind || ''}`}>{props.children}</span>
}

export function Notice(props: { kind?: 'info' | 'warn' | 'danger'; children: ReactNode }) {
  return <div className={`notice ${props.kind || 'info'}`} role="status">{props.children}</div>
}

export function DataTable(props: {
  headers: string[]
  rows: ReactNode[][]
  empty?: string
  wrapColumns?: number[]
}) {
  if (!props.rows.length) {
    return <div className="empty">{props.empty || 'Kayıt bulunmuyor.'}</div>
  }
  return (
    <div className="table-wrap">
      <table className="data">
        <thead>
          <tr>{props.headers.map((h) => <th key={h}>{h}</th>)}</tr>
        </thead>
        <tbody>
          {props.rows.map((r, i) => (
            <tr key={i}>
              {r.map((c, j) => (
                <td key={j} className={props.wrapColumns?.includes(j) ? 'wrap' : undefined}>{c}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

export function EmptyState(props: { icon?: string; title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="empty">
      <div className="big">{props.icon || '◻'}</div>
      <div style={{ fontWeight: 600, color: 'var(--navy)', marginBottom: 6 }}>{props.title}</div>
      {props.children && <div style={{ maxWidth: 560, margin: '0 auto 12px' }}>{props.children}</div>}
      {props.action}
    </div>
  )
}
