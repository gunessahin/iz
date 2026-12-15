import { useState, type ReactNode } from 'react'

export function Card(props: {
  title?: string
  hint?: string
  actions?: ReactNode
  children: ReactNode
  className?: string
  tight?: boolean
  collapsible?: boolean
  defaultOpen?: boolean
  onOpenChange?: (open: boolean) => void
}) {
  const [open, setOpen] = useState(!props.collapsible || Boolean(props.defaultOpen))
  const heading = (
    <>
      {props.title && <span className="card-title">{props.title}</span>}
      {props.hint && <span className="hint">{props.hint}</span>}
    </>
  )

  return (
    <section className={`card${props.tight ? ' tight' : ''}${props.className ? ' ' + props.className : ''}`}>
      {(props.title || props.actions) && (
        <div className="row" style={{ marginBottom: props.hint ? 2 : 12 }}>
          {props.collapsible ? (
            <button
              type="button"
              className="card-toggle"
              aria-expanded={open}
              onClick={() => {
                const next = !open
                setOpen(next)
                props.onOpenChange?.(next)
              }}
            >
              <span className="chevron" aria-hidden="true">{open ? '▾' : '▸'}</span>
              <span style={{ minWidth: 0 }}>{heading}</span>
            </button>
          ) : (
            <div style={{ minWidth: 0 }}>{heading}</div>
          )}
          <div className="spacer" />
          {props.actions}
        </div>
      )}
      <div style={{ display: open ? undefined : 'none' }}>{props.children}</div>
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
