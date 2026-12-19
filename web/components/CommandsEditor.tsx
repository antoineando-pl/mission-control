import { CaretDownIcon } from '@phosphor-icons/react/CaretDown'
import { PlusIcon } from '@phosphor-icons/react/Plus'
import { TrashIcon } from '@phosphor-icons/react/Trash'
import { BUILTIN_COMMANDS, BUILTIN_LABELS, COMMAND_KIND_LABELS, COMMAND_KINDS, COMMAND_VARIABLES, VARIABLE_HINTS, type CommandKind } from '../../shared/commands.ts'
import type { BuiltinCommand } from '../../shared/types.ts'
import { newCommandDraft, type CommandDraft, type CommandDraftErrors } from '../lib/settingsForm.ts'
import { Button } from './Buttons.tsx'
import { Icon } from './Icon.tsx'

const PLACEHOLDERS: Record<Exclude<CommandKind, 'builtin'>, string> = {
  url: 'e.g. {reviewApp}/admin',
  terminal: 'e.g. npm test, or {arg}',
  opencode: 'e.g. Run the QA checklist on {branch}. {arg}',
  worktree: 'e.g. {arg}',
}

const TEMPLATE_LABELS: Record<Exclude<CommandKind, 'builtin'>, string> = {
  url: 'Link',
  terminal: 'Command',
  opencode: 'Prompt',
  worktree: 'Prompt',
}

/** A native select in the fields' frame, its caret drawn (the native one hidden) */
function Select<T extends string>({ id, value, options, onChange, label }: { id: string; value: T; options: readonly { value: T; label: string }[]; onChange: (v: T) => void; label: string }) {
  return (
    <span className="field-select">
      <select id={id} value={value} onChange={(e) => onChange(e.target.value as T)} aria-label={label}>
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
      <Icon of={CaretDownIcon} size="xs" className="field-select-caret" />
    </span>
  )
}

/**
 * v82: an editable list of ⌘K commands (Settings' global ones, a repo's own): each line its name ("/name"), what it
 * says in ⌘K, what it does and its link, command or prompt (or the app's action); Remove on each, Add command under
 * them. Saved by the card's Save, errors under their line once a save was tried
 */
export function CommandsEditor({
  idPrefix,
  drafts,
  errors,
  onChange,
}: {
  /** Its inputs' ids start with it (`<prefix>-<key>-name`), for the focus on the first error */
  idPrefix: string
  drafts: CommandDraft[]
  errors: CommandDraftErrors
  onChange: (drafts: CommandDraft[]) => void
}) {
  const edit = (key: string, patch: Partial<CommandDraft>) => onChange(drafts.map((d) => (d.key === key ? { ...d, ...patch } : d)))
  const add = () => {
    const next = newCommandDraft()
    onChange([...drafts, next])
    // The new line's name, to type it at once
    requestAnimationFrame(() => document.getElementById(`${idPrefix}-${next.key}-name`)?.focus())
  }
  return (
    <div className="commands-editor">
      {drafts.length > 0 ? (
        <ul className="command-lines">
          {drafts.map((d) => {
            const e = errors[d.key] ?? {}
            const id = (f: string) => `${idPrefix}-${d.key}-${f}`
            const shown = d.name.trim() ? `/${d.name.trim()}` : 'this command'
            const described = (f: string) => (e[f as keyof typeof e] ? `${id(f)}-error` : undefined)
            return (
              <li key={d.key} className={`command-line${Object.keys(e).length ? ' has-error' : ''}`} data-command={d.name}>
                <div className="command-row">
                  <span className="command-name-field">
                    <span className="command-slash" aria-hidden>
                      /
                    </span>
                    <input
                      id={id('name')}
                      className="field-input mono"
                      value={d.name}
                      onChange={(ev) => edit(d.key, { name: ev.target.value })}
                      placeholder="name"
                      aria-label="Name, typed after /"
                      aria-invalid={e.name ? true : undefined}
                      aria-describedby={described('name')}
                      spellCheck={false}
                      autoComplete="off"
                    />
                  </span>
                  <input
                    id={id('description')}
                    className="field-input command-description"
                    value={d.description}
                    onChange={(ev) => edit(d.key, { description: ev.target.value })}
                    placeholder="What it does, as ⌘K says it"
                    aria-label={`What ${shown} does, as ⌘K says it`}
                    aria-invalid={e.description ? true : undefined}
                    aria-describedby={described('description')}
                    autoComplete="off"
                  />
                  <Button
                    variant="ghost"
                    className="icon-button"
                    icon={<Icon of={TrashIcon} />}
                    aria-label={`Remove ${shown}`}
                    title={`Remove ${shown} (saved with Save)`}
                    onClick={() => onChange(drafts.filter((x) => x.key !== d.key))}
                  />
                </div>
                <div className="command-row">
                  <Select
                    id={id('kind')}
                    value={d.kind}
                    options={COMMAND_KINDS.map((k) => ({ value: k, label: COMMAND_KIND_LABELS[k] }))}
                    onChange={(kind) => edit(d.key, { kind })}
                    label={`What ${shown} does`}
                  />
                  {d.kind === 'builtin' ? (
                    <Select<BuiltinCommand>
                      id={id('template')}
                      value={d.builtin}
                      options={BUILTIN_COMMANDS.map((b) => ({ value: b, label: BUILTIN_LABELS[b] }))}
                      onChange={(builtin) => edit(d.key, { builtin })}
                      label={`The action ${shown} runs`}
                    />
                  ) : (
                    <input
                      id={id('template')}
                      className="field-input mono"
                      value={d.template}
                      onChange={(ev) => edit(d.key, { template: ev.target.value })}
                      placeholder={PLACEHOLDERS[d.kind]}
                      aria-label={`${TEMPLATE_LABELS[d.kind]} of ${shown}`}
                      aria-invalid={e.template ? true : undefined}
                      aria-describedby={described('template')}
                      spellCheck={false}
                      autoComplete="off"
                    />
                  )}
                </div>
                {(['name', 'description', 'template'] as const).map(
                  (f) =>
                    e[f] && (
                      <span key={f} className="field-error" id={id(f) + '-error'}>
                        {e[f]}
                      </span>
                    ),
                )}
              </li>
            )
          })}
        </ul>
      ) : (
        <p className="settings-empty">No command yet.</p>
      )}
      <div className="commands-foot">
        <Button size="small" icon={<Icon of={PlusIcon} />} onClick={add}>
          Add command
        </Button>
        <p className="settings-hint commands-variables">
          In links, commands and prompts:{' '}
          {COMMAND_VARIABLES.map((v, i) => (
            <span key={v}>
              {i > 0 && ' · '}
              <code>{`{${v}}`}</code> {VARIABLE_HINTS[v]}
            </span>
          ))}
          . A command whose variable has nothing here is off, with the reason.
        </p>
      </div>
    </div>
  )
}
