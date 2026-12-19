/**
 * An on/off switch (v73, `.switch` in base.css): a checkbox with the switch role, its state also said in words next to
 * it ("On" / "Off", both in one cell so nothing moves). `label` is its accessible name when no visible text names it
 */
export function Switch({
  checked,
  onChange,
  label,
  disabled,
  title,
  id,
}: {
  checked: boolean
  onChange: (on: boolean) => void
  label: string
  disabled?: boolean
  title?: string
  id?: string
}) {
  return (
    <label className={`switch${checked ? ' is-on' : ''}${disabled ? ' is-disabled' : ''}`} title={title}>
      <input id={id} type="checkbox" role="switch" checked={checked} disabled={disabled} aria-label={label} onChange={(e) => onChange(e.target.checked)} />
      <span className="switch-state" aria-hidden>
        <span className={checked ? undefined : 'off'}>On</span>
        <span className={checked ? 'off' : undefined}>Off</span>
      </span>
    </label>
  )
}
