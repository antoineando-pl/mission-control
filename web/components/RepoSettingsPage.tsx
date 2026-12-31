import { TrashIcon } from '@phosphor-icons/react/Trash'
import { useEffect, useState, type ReactNode } from 'react'
import type { RepoSettings, RepoStatus } from '../../shared/types.ts'
import { errorMessage, shortenHome } from '../lib/format.ts'
import {
  checkCommandDrafts,
  checkRepoForm,
  commandErrorCount,
  firstCommandError,
  firstError,
  formChanged,
  githubAccountHint,
  REPO_FIELDS,
  repoFormOf,
  repoFromForm,
  type FormErrors,
  type RepoForm,
  type RepoFormField,
  withDevCommand,
} from '../lib/settingsForm.ts'
import { Banner } from './Banner.tsx'
import { Button } from './Buttons.tsx'
import { CommandsEditor } from './CommandsEditor.tsx'
import { Icon } from './Icon.tsx'
import { Modal } from './Modal.tsx'
import { Field, FieldInput, SaveStatus, type SaveState } from './SettingsFields.tsx'
import { Switch } from './Switch.tsx'

/**
 * A repo's Settings page (v73, `{ kind: 'settings', repo }`): the Repository card (main checkout and GitHub as read,
 * its name), one card per feature with its switch and its fields (greyed and kept while off), and "Remove from Mission
 * Control". Saved with an explicit Save: a save restarts the repo's sources, so it happens once per edit, not per key
 * stroke or blur. Errors show under their field after a Save, and the focus goes to the first one
 */
export function RepoSettingsPage({
  repo,
  status,
  accounts,
  locked,
  added,
  onDismissAdded,
  onSaved,
  onRemoved,
  onUnsaved,
  header,
}: {
  repo: RepoSettings
  status: RepoStatus | null
  /** v143: the accounts gh is signed in to (null: not known), offered for its GitHub account */
  accounts: string[] | null
  /** Why saving is off (settings.json unreadable, an env override); every control is disabled then */
  locked: string | null
  /** What adding it had to say, shown once on top */
  added: string | null
  onDismissAdded: () => void
  onSaved: () => Promise<void>
  onRemoved: () => Promise<void>
  /** v74: says whether it has changes not saved (its name) or not (null), for leaving it to ask first */
  onUnsaved: (name: string | null) => void
  header: ReactNode
}) {
  // What is saved: the page's own copy, updated by its saves (the view's reload comes after)
  const [base, setBase] = useState(repo)
  const [form, setForm] = useState(() => repoFormOf(repo))
  const [state, setState] = useState<SaveState>({ kind: 'idle' })
  const [tried, setTried] = useState(false)
  const [confirming, setConfirming] = useState(false)
  // Removed: its changes go with it, leaving asks nothing
  const [removed, setRemoved] = useState(false)
  const github = status?.github ?? null
  const name = base.name || base.id
  const dirty = formChanged(base, form)
  const errors: FormErrors<RepoFormField> = tried ? checkRepoForm(form, { github: !!github, accounts }) : {}
  const commandErrors = tried ? checkCommandDrafts(form.commands) : {}
  const count = Object.keys(errors).length + commandErrorCount(commandErrors)
  const unsaved = dirty && !removed ? name : null
  useEffect(() => {
    onUnsaved(unsaved)
    return () => onUnsaved(null)
  }, [unsaved, onUnsaved])

  const set = (patch: Partial<RepoForm>) => {
    setForm((f) => ({ ...f, ...patch }))
    if (state.kind === 'saved' || state.kind === 'failed') setState({ kind: 'idle' })
  }
  const save = async () => {
    if (!window.mc || state.kind === 'saving' || locked || !dirty) return
    setTried(true)
    const first = firstError(REPO_FIELDS, checkRepoForm(form, { github: !!github, accounts }))
    const firstCommand = firstCommandError('repo-cmd', form.commands, checkCommandDrafts(form.commands))
    if (first || firstCommand) {
      setState({ kind: 'idle' })
      document.getElementById(first ? `repo-${first}` : firstCommand!)?.focus()
      return
    }
    setState({ kind: 'saving' })
    try {
      const saved = await window.mc.settings.saveRepo(repoFromForm(base, form, accounts))
      setBase(saved)
      setForm(repoFormOf(saved))
      setTried(false)
      setState({ kind: 'saved', text: `Saved: ${saved.name || saved.id}'s sources restart, the sidebar follows in a few seconds.` })
      await onSaved()
    } catch (e) {
      setState({ kind: 'failed', text: errorMessage(e) })
    }
  }
  const text = (field: RepoFormField & keyof RepoForm, placeholder?: string, label?: string, fieldId?: string) => (
    <FieldInput
      id={`repo-${field}`}
      fieldId={fieldId}
      value={form[field] as string}
      onChange={(v) => set({ [field]: v } as Partial<RepoForm>)}
      error={errors[field]}
      placeholder={placeholder}
      label={label}
    />
  )

  return (
    <>
      {header}
      <div className="pane-scroll">
        <form
          className="settings repo-settings"
          onSubmit={(e) => {
            e.preventDefault()
            void save()
          }}
        >
          {locked && <Banner>{locked}</Banner>}
          {added && (
            <div className="notice" onClick={onDismissAdded} title="Click to dismiss" role="status">
              {added}
            </div>
          )}
          {status?.error && <Banner>{status.error}: its worktrees can't be listed. Saving checks the folder again.</Banner>}

          <section className="settings-card" aria-labelledby="repo-card-title">
            <header className="card-band">
              <h2 id="repo-card-title">Repository</h2>
              <span className="settings-card-sub mono">{base.id}</span>
            </header>
            <fieldset className="settings-fields" disabled={!!locked}>
              <Field id="repo-path" label="Main checkout" hint="Its worktrees are listed. For another folder, remove it and add that one">
                <FieldInput id="repo-path" value={shortenHome(base.path)} readOnly />
              </Field>
              <Field id="repo-github" label="GitHub" hint="Read from origin">
                <FieldInput id="repo-github" value={github ?? (status ? 'No GitHub remote' : '…')} readOnly />
              </Field>
              <Field
                id="repo-githubAccount"
                label="GitHub account"
                hint={githubAccountHint(accounts)}
                error={errors.githubAccount}
              >
                <FieldInput
                  id="repo-githubAccount"
                  value={form.githubAccount}
                  onChange={(v) => set({ githubAccount: v })}
                  error={errors.githubAccount}
                  placeholder="gh’s active account"
                  list={accounts?.length ? 'repo-githubAccount-list' : undefined}
                />
                {!!accounts?.length && (
                  <datalist id="repo-githubAccount-list">
                    {accounts.map((a) => (
                      <option key={a} value={a} />
                    ))}
                  </datalist>
                )}
              </Field>
              <Field id="repo-name" label="Name" hint={<>In the sidebar; its id, {base.id}, when empty</>} error={errors.name}>
                <FieldInput id="repo-name" value={form.name} onChange={(v) => set({ name: v })} error={errors.name} placeholder={base.id} mono={false} />
              </Field>
            </fieldset>
          </section>

          <FeatureCard
            id="repo-prs"
            title="Pull requests and reviews"
            sub={github ? 'PR state, Reviews, the merge queue' : 'No GitHub remote: origin isn’t on GitHub'}
            on={form.prs && !!github}
            onToggle={(on) => set({ prs: on })}
            locked={locked}
            switchDisabled={!github}
            switchTitle={github ? undefined : 'No GitHub remote: its origin isn’t on GitHub'}
          >
            <Field
              id="repo-reviews"
              label="Reviews"
              hint="Off for a repo you work on alone: no approval shown nor waited for, a clean PR is ready to merge"
            >
              <Switch id="repo-reviews" checked={form.reviews} onChange={(on) => set({ reviews: on })} label="Reviews" />
            </Field>
            <Field id="repo-botReviewers" label="Bot reviewers" hint="Their approvals count as bot approvals: logins, by commas or spaces" error={errors.botReviewers}>
              {text('botReviewers', 'e.g. review-bot, ci-bot')}
            </Field>
          </FeatureCard>

          <FeatureCard id="repo-linear" title="Linear" sub="Ticket links from branch names and PR titles" on={form.linear} onToggle={(on) => set({ linear: on })} locked={locked}>
            <Field id="repo-workspace" label="Workspace" hint="As in linear.app/…" error={errors.workspace}>
              {text('workspace', 'e.g. acme')}
            </Field>
            <Field id="repo-ticketKeys" label="Ticket keys" hint="In branches and PR titles, e.g. ABC-123: by commas or spaces" error={errors.ticketKeys}>
              {text('ticketKeys', 'e.g. ABC')}
            </Field>
          </FeatureCard>

          <FeatureCard
            id="repo-reviewApps"
            title="Review apps"
            sub={
              <>
                Kubernetes review apps scaled by KEDA (<code>pr&lt;N&gt;-rollout</code>, the supported naming); needs kubectl
              </>
            }
            on={form.reviewApps}
            onToggle={(on) => set({ reviewApps: on })}
            locked={locked}
          >
            <Field id="repo-bodyBlock" label="PR body block" hint="Its links, between its start and end comments" error={errors.bodyBlock}>
              {text('bodyBlock', 'e.g. review_app')}
            </Field>
            <Field id="repo-deployCheck" label="Deploy check" hint="The check that deploys it: says which commit runs" error={errors.deployCheck}>
              {text('deployCheck', 'Optional, e.g. deploy_review_app')}
            </Field>
            <Field
              id="repo-kubeContext"
              label="Kubernetes"
              hint="Context · namespace, read-only. Empty: links and Wake only"
              error={errors.kubeContext ?? errors.kubeNamespace}
            >
              {text('kubeContext', 'Context', 'Kubernetes context')}
              <span className="field-sep" aria-hidden>
                ·
              </span>
              {text('kubeNamespace', 'Namespace', 'Kubernetes namespace', 'repo-kubeContext')}
            </Field>
            <Field id="repo-signInHint" label="Sign-in hint" hint="Said when the cloud session has expired" error={errors.signInHint}>
              {text('signInHint', 'Optional, e.g. run bin/cloud-login')}
            </Field>
          </FeatureCard>

          <FeatureCard
            id="repo-setup"
            title="New worktrees"
            sub="A setup tab next to the agent's"
            on={form.setupTab}
            onToggle={(on) => set({ setupTab: on })}
            switchLabel="Setup tab"
            locked={locked}
          >
            <Field id="repo-setupCommand" label="Setup command" hint="Runs in the new worktree's second tab" error={errors.setupCommand}>
              {text('setupCommand', 'e.g. npm install')}
            </Field>
          </FeatureCard>

          <FeatureCard
            id="repo-devServer"
            title="Dev server"
            sub={
              <>
                Started by <kbd>/dev</kbd> in ⌘K, in a worktree’s Dev server tab, each worktree on its own port
              </>
            }
            on={form.devServer}
            // Switched on, /dev joins its commands below (unless one starts it already), to keep or rename before saving
            onToggle={(on) => set(on ? { devServer: true, commands: withDevCommand(form.commands) } : { devServer: false })}
            locked={locked}
          >
            <Field
              id="repo-devCommand"
              label="Command"
              hint={
                <>
                  Runs in the worktree. Variables: <code>{'{port}'}</code> <code>{'{portOffset}'}</code> (0 in the main checkout, 10, 20… in a worktree)
                </>
              }
              error={errors.devCommand}
            >
              {text('devCommand', 'e.g. npm run dev -- --port {port}')}
            </Field>
            <Field id="repo-devPort" label="Port" hint="The main checkout’s; a worktree’s adds its offset, the same at every run" error={errors.devPort}>
              {text('devPort', '3000')}
            </Field>
          </FeatureCard>

          <section className="settings-card" aria-labelledby="repo-hooks-title" data-card="hooks">
            <header className="card-band">
              <h2 id="repo-hooks-title">Worktree hooks</h2>
              <span className="settings-card-sub">Shell commands run in the worktree as Mission Control creates or deletes one. Empty: none</span>
            </header>
            <fieldset className="settings-fields" disabled={!!locked}>
              <Field
                id="repo-afterCreate"
                label="After create"
                hint={
                  <>
                    Before its tabs open. Variables: <code>{'{mainCheckout}'}</code> <code>{'{worktree}'}</code> <code>{'{branch}'}</code>
                  </>
                }
                error={errors.afterCreate}
              >
                {text('afterCreate', 'e.g. bin/link-local-files {mainCheckout}')}
              </Field>
              <Field id="repo-beforeRemove" label="Before delete" hint="First, while its processes still run. If it fails, nothing is deleted" error={errors.beforeRemove}>
                {text('beforeRemove', 'e.g. bin/stop-servers')}
              </Field>
            </fieldset>
          </section>

          <section className="settings-card" aria-labelledby="repo-commands-title" data-card="commands">
            <header className="card-band">
              <h2 id="repo-commands-title">Commands</h2>
              <span className="settings-card-sub">
                Its own in ⌘K (type <kbd>/</kbd>), while one of its worktrees or PRs is open. One named like a global command replaces it
              </span>
            </header>
            <fieldset className="settings-fields" disabled={!!locked}>
              <CommandsEditor idPrefix="repo-cmd" drafts={form.commands} errors={commandErrors} onChange={(commands) => set({ commands })} />
            </fieldset>
          </section>

          <section className="settings-card settings-danger" aria-labelledby="repo-remove-title">
            <div className="danger-row">
              <div className="field-label">
                <span className="field-name" id="repo-remove-title">
                  Remove from Mission Control
                </span>
                <span className="field-hint">Its folder, worktrees, terminals and stored data stay; adding it again finds them</span>
              </div>
              <span className="spacer" />
              <Button variant="danger" icon={<Icon of={TrashIcon} />} disabled={!!locked} onClick={() => setConfirming(true)}>
                Remove…
              </Button>
            </div>
          </section>

          <div className="settings-savebar">
            <SaveStatus state={state} dirty={dirty} errors={count} />
            <span className="spacer" />
            <Button
              onClick={() => {
                setForm(repoFormOf(base))
                setTried(false)
                setState({ kind: 'idle' })
              }}
              disabled={!dirty || state.kind === 'saving'}
            >
              Cancel
            </Button>
            <Button type="submit" variant="primary" busy={state.kind === 'saving'} busyLabel="Saving…" disabled={!dirty || !!locked}>
              Save
            </Button>
          </div>
        </form>
      </div>
      {confirming && (
        <RemoveRepoDialog
          repo={base}
          name={name}
          onCancel={() => setConfirming(false)}
          onRemoved={() => {
            setRemoved(true)
            onUnsaved(null)
            return onRemoved()
          }}
        />
      )}
    </>
  )
}

/** A feature's card: its switch in the head, its fields below, greyed (disabled, kept) while it is off */
function FeatureCard({
  id,
  title,
  sub,
  on,
  onToggle,
  switchLabel,
  switchDisabled,
  switchTitle,
  locked,
  children,
}: {
  id: string
  title: string
  sub: ReactNode
  on: boolean
  onToggle: (on: boolean) => void
  /** The switch's name, when it isn't the card's title */
  switchLabel?: string
  switchDisabled?: boolean
  switchTitle?: string
  locked: string | null
  children: ReactNode
}) {
  return (
    <section className={`settings-card feature-card${on ? '' : ' is-off'}`} aria-labelledby={`${id}-title`} data-feature={id}>
      <header className="card-band">
        <h2 id={`${id}-title`}>{title}</h2>
        <span className="settings-card-sub">{sub}</span>
        <span className="spacer" />
        <Switch id={`${id}-switch`} checked={on} onChange={onToggle} label={switchLabel ?? title} disabled={!!locked || switchDisabled} title={switchTitle} />
      </header>
      <fieldset className="settings-fields" disabled={!on || !!locked}>
        {children}
      </fieldset>
    </section>
  )
}

/** "Remove from Mission Control", confirmed: what leaves (the sidebar, its sources) and what stays (everything on disk) */
function RemoveRepoDialog({ repo, name, onCancel, onRemoved }: { repo: RepoSettings; name: string; onCancel: () => void; onRemoved: () => Promise<void> }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const remove = async () => {
    if (!window.mc || busy) return
    setBusy(true)
    setError(null)
    try {
      await window.mc.settings.removeRepo(repo.id)
      await onRemoved()
    } catch (e) {
      setError(errorMessage(e))
      setBusy(false)
    }
  }
  return (
    <Modal busy={busy} onCancel={onCancel}>
      <div className="modal remove-repo-dialog" role="dialog" aria-modal="true" aria-labelledby="remove-repo-title">
        <h2 id="remove-repo-title">Remove {name} from Mission Control?</h2>
        <p className="muted">
          It leaves the sidebar and Mission Control stops reading it. Nothing on disk changes: <code>{shortenHome(repo.path)}</code>, its worktrees,
          their terminals, its agent reviews and what Mission Control remembers about it all stay. Adding it again finds them.
        </p>
        {error && <div className="banner">{error}</div>}
        <div className="modal-actions">
          <span className="hint">Writes settings.json only.</span>
          <div className="spacer" />
          <button type="button" onClick={onCancel} disabled={busy} autoFocus>
            Cancel
          </button>
          <Button variant="danger" icon={<Icon of={TrashIcon} />} busy={busy} busyLabel="Removing…" onClick={() => void remove()}>
            Remove
          </Button>
        </div>
      </div>
    </Modal>
  )
}
