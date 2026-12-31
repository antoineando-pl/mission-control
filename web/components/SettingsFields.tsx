import { CheckIcon } from '@phosphor-icons/react/Check'
import type { ReactNode } from 'react'
import { Icon } from './Icon.tsx'

// v73: the pieces of Settings' forms (a repo's page, the General card): a field's line, its input, and what a save
// says next to its buttons.

/** A field's line: its name over a hint on the left, the control and its error on the right */
export function Field({
  id,
  label,
  hint,
  error,
  after,
  children,
}: {
  id: string
  label: string
  hint: ReactNode
  error?: string
  /** Under the control (before its error): what its check found */
  after?: ReactNode
  children: ReactNode
}) {
  return (
    <div className={`field-row${error ? ' has-error' : ''}`}>
      <div className="field-label">
        <label htmlFor={id} className="field-name">
          {label}
        </label>
        <span className="field-hint" id={`${id}-hint`}>
          {hint}
        </span>
      </div>
      <div className="field-control">
        <div className="field-inputs">{children}</div>
        {after}
        {error && (
          <span className="field-error" id={`${id}-error`}>
            {error}
          </span>
        )}
      </div>
    </div>
  )
}

/** A text field in mono (commands, names, paths); read-only ones are tinted. Its line's hint and error describe it */
export function FieldInput({
  id,
  value,
  onChange,
  error,
  placeholder,
  readOnly,
  label,
  fieldId = id,
  mono = true,
  list,
}: {
  id: string
  value: string
  onChange?: (value: string) => void
  error?: string
  placeholder?: string
  readOnly?: boolean
  /** Its accessible name, when its line's label names another input */
  label?: string
  /** Its line's id, when it isn't the line's first input: the hint and error it is described by */
  fieldId?: string
  mono?: boolean
  /** v143: the id of a `<datalist>` it suggests from */
  list?: string
}) {
  return (
    <input
      id={id}
      className={`field-input${mono ? ' mono' : ''}`}
      value={value}
      readOnly={readOnly}
      onChange={(e) => onChange?.(e.target.value)}
      placeholder={placeholder}
      aria-label={label}
      aria-invalid={error ? true : undefined}
      aria-describedby={error ? `${fieldId}-hint ${fieldId}-error` : `${fieldId}-hint`}
      spellCheck={false}
      autoComplete="off"
      list={list}
    />
  )
}

export type SaveState = { kind: 'idle' } | { kind: 'saving' } | { kind: 'saved'; text: string } | { kind: 'failed'; text: string }

/** Next to Save: what the form holds (no changes, unsaved, fields to fix), then how the last save went. A live region */
export function SaveStatus({ state, dirty, errors }: { state: SaveState; dirty: boolean; errors: number }) {
  let body: ReactNode
  if (state.kind === 'failed') body = <span className="bad">Not saved: {state.text}</span>
  else if (errors) body = <span className="bad">{errors === 1 ? '1 field to fix' : `${errors} fields to fix`}</span>
  else if (state.kind === 'saving') body = <span className="faint">Saving…</span>
  else if (dirty) body = <span className="save-dirty">Unsaved changes</span>
  else if (state.kind === 'saved')
    body = (
      <span className="good-text">
        <Icon of={CheckIcon} className="lead-ic" />
        {state.text}
      </span>
    )
  else body = <span className="faint">No changes</span>
  return (
    <span className="save-status" role="status">
      {body}
    </span>
  )
}
