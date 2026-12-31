import { ArrowClockwiseIcon } from '@phosphor-icons/react/ArrowClockwise'
import { ArrowDownIcon } from '@phosphor-icons/react/ArrowDown'
import { ArrowLeftIcon } from '@phosphor-icons/react/ArrowLeft'
import { ArrowSquareOutIcon } from '@phosphor-icons/react/ArrowSquareOut'
import { ArrowUpIcon } from '@phosphor-icons/react/ArrowUp'
import { CaretRightIcon } from '@phosphor-icons/react/CaretRight'
import { FolderSimpleIcon } from '@phosphor-icons/react/FolderSimple'
import { PlusIcon } from '@phosphor-icons/react/Plus'
import { useEffect, useRef, useState } from 'react'
import { DEFAULT_HARNESS } from '../../shared/harness.ts'
import type { Prerequisite, RepoId, SettingsView as SettingsData } from '../../shared/types.ts'
import type { DaemonSnapshot } from '../lib/daemon.ts'
import { errorMessage, shortenHome } from '../lib/format.ts'
import { checkedAgo, prerequisiteLine, prerequisitesSummary, type PrerequisiteLine } from '../lib/prerequisites.ts'
import { repoSettings, SETTINGS, type Route } from '../lib/route.ts'
import {
  addPlan,
  checkCommandDrafts,
  checkGeneral,
  commandDraftsOf,
  commandErrorCount,
  commandsChanged,
  commandsFromDrafts,
  featureChips,
  firstCommandError,
  generalChanged,
  generalFormOf,
  harnessOptions,
  movedIds,
  type CommandDraft,
  type GeneralForm,
} from '../lib/settingsForm.ts'
import { Banner } from './Banner.tsx'
import { Button } from './Buttons.tsx'
import { CommandsEditor } from './CommandsEditor.tsx'
import { CopyButton } from './CopyButton.tsx'
import { DaemonCard } from './DaemonCard.tsx'
import { Icon } from './Icon.tsx'
import { RepoSettingsPage } from './RepoSettingsPage.tsx'
import { SegmentedControl } from './SegmentedControl.tsx'
import { Field, FieldInput, SaveStatus, type SaveState } from './SettingsFields.tsx'
import { StatusSticker } from './StatusSticker.tsx'

/**
 * Settings (v72), a main-pane view (⌘, or the sidebar's gear; Esc goes back): the Prerequisites card, (v103) the
 * Terminal daemon card, then (v73) the Repositories and General cards; with a repo in the route, that repo's page. The
 * settings are read when the view opens and again after each save; saving is off, with the reason once at the top,
 * while `readOnly` says so.
 */
export function SettingsView({
  route,
  prerequisites,
  daemon,
  now,
  onRoute,
  onUnsaved,
}: {
  route: Extract<Route, { kind: 'settings' }>
  prerequisites: Prerequisite[]
  /** v103: what the Terminal daemon card shows; left out in browser mode (no terminals), which hides it */
  daemon?: DaemonSnapshot
  now: number
  onRoute: (route: Route) => void
  /** v74: a repo's page has changes not saved (its name), or none: leaving it asks first */
  onUnsaved: (name: string | null) => void
}) {
  const [data, setData] = useState<SettingsData | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  // What "Add repository…" has to say on the new repo's page (a worktree picked adds its main checkout)
  const [added, setAdded] = useState<{ repo: RepoId; text: string } | null>(null)
  // Said once: gone when its page is left
  if (added && route.repo !== added.repo) setAdded(null)
  const check = usePrerequisiteCheck(prerequisites)
  const load = async () => {
    if (!window.mc) return
    try {
      setData(await window.mc.settings.get())
      setLoadError(null)
    } catch (e) {
      setLoadError(errorMessage(e))
    }
  }
  useEffect(() => void load(), [])

  const locked = data?.readOnly ?? null
  const repoId = route.repo ?? null
  const repo = repoId && data ? (data.settings.repos.find((r) => r.id === repoId) ?? null) : null
  // A repo removed, or a route stored for a repo gone since: Settings
  const gone = !!repoId && !!data && !repo
  useEffect(() => {
    if (gone) onRoute(SETTINGS)
  }, [gone, onRoute])

  if (repoId) {
    if (!repo || !data)
      return (
        <>
          <RepoHeader name={repoId} path={null} onBack={() => onRoute(SETTINGS)} />
          <div className="pane-scroll">
            <div className="settings">{loadError ? <Banner>Couldn't read the settings: {loadError}</Banner> : <p className="settings-empty">Loading…</p>}</div>
          </div>
        </>
      )
    return (
      <RepoSettingsPage
        key={repo.id}
        repo={repo}
        status={data.repos.find((s) => s.id === repo.id) ?? null}
        accounts={data.githubAccounts ?? null}
        locked={locked}
        added={added?.repo === repo.id ? added.text : null}
        onDismissAdded={() => setAdded(null)}
        onSaved={load}
        onUnsaved={onUnsaved}
        onRemoved={async () => {
          await load()
          onRoute(SETTINGS)
        }}
        header={<RepoHeader name={repo.name || repo.id} path={repo.path} onBack={() => onRoute(SETTINGS)} />}
      />
    )
  }

  return (
    <>
      <header className="pane-bar pane-head">
        <h1 className="pane-heading" tabIndex={-1}>
          Settings
        </h1>
        <span className="bar-sub">⌘, · Esc goes back</span>
      </header>
      <div className="pane-scroll">
        <div className="settings">
          {locked && <Banner>{locked}</Banner>}
          {loadError && (
            <Banner>
              Couldn't read the settings: {loadError}{' '}
              <button type="button" className="link" onClick={() => void load()}>
                Try again
              </button>
            </Banner>
          )}
          <PrerequisitesCard check={check} now={now} />
          {daemon && <DaemonCard snapshot={daemon} now={now} />}
          <RepositoriesCard
            data={data}
            locked={locked}
            onChanged={load}
            onOpen={(id) => onRoute(repoSettings(id))}
            onAdded={async (id, text) => {
              await load()
              setAdded({ repo: id, text })
              onRoute(repoSettings(id))
            }}
          />
          <GeneralCard data={data} locked={locked} prerequisites={check.list} onSaved={load} />
          <CommandsCard data={data} locked={locked} onSaved={load} />
        </div>
      </div>
    </>
  )
}

/** A repo page's header: back to Settings, its name as the heading, its main checkout */
function RepoHeader({ name, path, onBack }: { name: string; path: string | null; onBack: () => void }) {
  return (
    <header className="pane-bar pane-head">
      <Button variant="ghost" size="small" className="settings-back" icon={<Icon of={ArrowLeftIcon} />} onClick={onBack} title="Back to Settings (Esc)">
        Settings
      </Button>
      <h1 className="pane-heading" tabIndex={-1}>
        {name}
      </h1>
      {path && <span className="bar-sub mono">{shortenHome(path)}</span>}
    </header>
  )
}

/** The newer of two checks (by when they ran): the one this view asked for, or the snapshot's (a save re-checks) */
const newer = (a: readonly Prerequisite[] | null, b: readonly Prerequisite[]) => {
  const at = (l: readonly Prerequisite[]) => Math.max(0, ...l.map((p) => p.checkedAt))
  return a && at(a) > at(b) ? a : b
}

interface PrerequisiteCheck {
  list: readonly Prerequisite[]
  checking: boolean
  error: string | null
  check: () => void
}

/**
 * The checks, run again when Settings opens (a tool installed since the app started shows at once) and on "Check
 * again" (read-only commands only); meanwhile the last check shows. Shared by the Prerequisites card and the General
 * card's editor line
 */
function usePrerequisiteCheck(snapshotList: Prerequisite[]): PrerequisiteCheck {
  const [checked, setChecked] = useState<Prerequisite[] | null>(null)
  const [checking, setChecking] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const check = () => {
    if (!window.mc) return
    setChecking(true)
    setError(null)
    window.mc.settings
      .prerequisites(true)
      .then(setChecked, (e: unknown) => setError(errorMessage(e)))
      .finally(() => setChecking(false))
  }
  useEffect(check, [])
  return { list: newer(checked, snapshotList), checking, error, check }
}

/** One line per tool (kubectl one per repo with a kube context): its sticker, its command, what was found, what needs it or what is off, and how to get it back */
function PrerequisitesCard({ check, now }: { check: PrerequisiteCheck; now: number }) {
  const { list, checking, error } = check
  const ago = checkedAgo(list, now)
  return (
    <section className="settings-card" aria-labelledby="settings-prerequisites" aria-busy={checking || undefined}>
      <header className="card-band">
        <h2 id="settings-prerequisites">Prerequisites</h2>
        <span className="settings-card-sub" role="status">
          {prerequisitesSummary(list)}
          {ago && ` · ${ago}`}
        </span>
        <span className="spacer" />
        <Button size="small" icon={<Icon of={ArrowClockwiseIcon} />} busy={checking} busyLabel="Checking…" onClick={check.check} title="Run the checks again (read-only commands)">
          Check again
        </Button>
      </header>
      {error && <Banner>Couldn't run the checks: {error}</Banner>}
      {list.length > 0 ? (
        <ul className="prereq-list">
          {list.map((p) => (
            <PrerequisiteRow key={`${p.tool}:${p.repo ?? ''}`} line={prerequisiteLine(p)} />
          ))}
        </ul>
      ) : (
        <p className="settings-empty">Checking the tools Mission Control runs…</p>
      )}
    </section>
  )
}

function PrerequisiteRow({ line }: { line: PrerequisiteLine }) {
  const { help } = line
  return (
    <li className={`prereq-line prereq-${line.tone}`} data-tool={line.command}>
      <StatusSticker kind={line.sticker} size="md" label={line.status} />
      <code className="prereq-command">{line.command}</code>
      <div className="prereq-text" title={line.detail ?? undefined}>
        <span className="prereq-title">{line.title}</span>
        <span className="prereq-sub">{line.sub}</span>
      </div>
      {help?.kind === 'link' && (
        <Button
          size="small"
          className="prereq-help"
          // Electron opens https pages in the browser (electron/main.ts' window open handler)
          onClick={() => window.open(help.url, '_blank', 'noreferrer')}
          title={`Opens ${help.url} in your browser`}
        >
          How to install
          <Icon of={ArrowSquareOutIcon} size="xs" className="after" />
        </Button>
      )}
      {help?.kind === 'command' && (
        <span className="prereq-help prereq-run">
          <span className="faint">Run</span>
          <code>{help.command}</code>
          <CopyButton text={help.command} label="Copy" title={`Copy “${help.command}”, to run in a terminal`} />
        </span>
      )}
    </li>
  )
}

/**
 * The repos, in the sidebar's order: each one's folder, name, main checkout and GitHub name (or why it can't be read),
 * its features as chips, up / down to reorder it, and its page. "Add repository…" picks a folder, inspects it, saves it
 * with the defaults and opens its page
 */
function RepositoriesCard({
  data,
  locked,
  onChanged,
  onOpen,
  onAdded,
}: {
  data: SettingsData | null
  locked: string | null
  onChanged: () => Promise<void>
  onOpen: (id: RepoId) => void
  onAdded: (id: RepoId, text: string) => Promise<void>
}) {
  const [adding, setAdding] = useState(false)
  const [error, setError] = useState<{ text: string; existing: RepoId | null } | null>(null)
  // The order shown while a move is saved (it shows at once; the file's order comes back with the reload)
  const [pending, setPending] = useState<RepoId[] | null>(null)
  const moving = useRef(false)
  const list = useRef<HTMLUListElement>(null)
  const repos = data?.settings.repos ?? []
  const order = pending ?? repos.map((r) => r.id)
  const shown = order.map((id) => repos.find((r) => r.id === id)).filter((r) => !!r)

  const move = async (id: RepoId, step: -1 | 1) => {
    if (!window.mc || moving.current) return
    const next = movedIds(order, id, step)
    if (next.join() === order.join()) return
    moving.current = true
    setError(null)
    setPending(next)
    // Its button keeps the focus as the line moves; at an end, the other one (this one is then disabled)
    requestAnimationFrame(() => {
      const line = list.current?.querySelector(`[data-repo="${CSS.escape(id)}"]`)
      const at = next.indexOf(id)
      const keep = (step < 0 && at === 0) || (step > 0 && at === next.length - 1) ? -step : step
      line?.querySelector<HTMLButtonElement>(`[data-move="${keep}"]`)?.focus()
    })
    try {
      await window.mc.settings.moveRepo(id, next.indexOf(id))
    } catch (e) {
      setError({ text: `Couldn't move it: ${errorMessage(e)}`, existing: null })
    } finally {
      await onChanged()
      setPending(null)
      moving.current = false
    }
  }

  const add = async () => {
    if (!window.mc || adding) return
    setError(null)
    const path = await window.mc.settings.pickDirectory().catch((e: unknown) => {
      setError({ text: errorMessage(e), existing: null })
      return null
    })
    if (!path) return
    setAdding(true)
    try {
      const plan = addPlan(await window.mc.settings.inspect(path))
      if (!plan.ok) {
        setError({ text: plan.error, existing: plan.existing })
        return
      }
      const saved = await window.mc.settings.saveRepo(plan.repo)
      const prs = saved.prs.enabled ? ' Its pull requests are on: switch on what else it uses, then Save.' : ' Switch on what it uses, then Save.'
      await onAdded(saved.id, `${saved.name || saved.id} is added: its worktrees show in the sidebar in a few seconds.${plan.note ? ` ${plan.note}` : ''}${prs}`)
    } catch (e) {
      setError({ text: errorMessage(e), existing: null })
    } finally {
      setAdding(false)
    }
  }

  return (
    <section className="settings-card" aria-labelledby="settings-repos">
      <header className="card-band">
        <h2 id="settings-repos">Repositories</h2>
        <span className="settings-card-sub">{data ? `${repos.length} · in the sidebar in this order` : 'Loading…'}</span>
      </header>
      {shown.length > 0 ? (
        <ul className="repo-list" ref={list}>
          {shown.map((repo, i) => {
            const status = data?.repos.find((s) => s.id === repo.id) ?? null
            const name = repo.name || repo.id
            return (
              <li key={repo.id} className="repo-line" data-repo={repo.id}>
                <Icon of={FolderSimpleIcon} size="md" />
                <div className="repo-text">
                  <button type="button" className="repo-open" onClick={() => onOpen(repo.id)} title={`Open ${name}'s settings`}>
                    {name}
                  </button>
                  <span className="repo-sub">
                    <span className="mono">{shortenHome(repo.path)}</span>
                    {' · '}
                    {status?.error ? <span className="bad">{status.error}</span> : <span>{status?.github ?? (status ? 'No GitHub remote' : '…')}</span>}
                  </span>
                </div>
                <ul className="repo-chips" aria-label="Features">
                  {featureChips(repo, status?.github ?? null).map((c) => (
                    <li key={c.label} className={`feature-chip${c.quiet ? ' quiet' : ''}`}>
                      {c.label}
                    </li>
                  ))}
                </ul>
                {shown.length > 1 && (
                  <span className="repo-move">
                    {([-1, 1] as const).map((step) => (
                      <Button
                        key={step}
                        variant="ghost"
                        className="icon-button"
                        data-move={step}
                        aria-label={`Move ${name} ${step < 0 ? 'up' : 'down'}`}
                        title={step < 0 ? 'Move up: earlier in the sidebar' : 'Move down: later in the sidebar'}
                        icon={<Icon of={step < 0 ? ArrowUpIcon : ArrowDownIcon} />}
                        disabled={!!locked || (step < 0 ? i === 0 : i === shown.length - 1)}
                        onClick={() => void move(repo.id, step)}
                      />
                    ))}
                  </span>
                )}
                <Icon of={CaretRightIcon} className="repo-caret" />
              </li>
            )
          })}
        </ul>
      ) : (
        data && (
          <p className="settings-empty">
            No repository yet. Add one: its worktrees, agent sessions and pull requests then show in the sidebar.
          </p>
        )
      )}
      {error && (
        <div className="settings-card-banner">
          <Banner>
            {error.text}
            {error.existing && (
              <>
                {' '}
                <button type="button" className="link" onClick={() => onOpen(error.existing!)}>
                  Open its settings
                </button>
              </>
            )}
          </Banner>
        </div>
      )}
      <footer className="settings-card-foot">
        <Button variant="primary" icon={<Icon of={PlusIcon} />} busy={adding} busyLabel="Adding…" disabled={!!locked || !data} onClick={() => void add()} title={locked ?? undefined}>
          Add repository…
        </Button>
        <span className="settings-hint">Pick its main checkout; the GitHub repo is read from origin.</span>
      </footer>
    </section>
  )
}

/**
 * For every repo: v94: the coding agent (with its check next to it), the editor CLI ("Open in editor", with its
 * check) and where the agent saves files
 */
function GeneralCard({
  data,
  locked,
  prerequisites,
  onSaved,
}: {
  data: SettingsData | null
  locked: string | null
  prerequisites: readonly Prerequisite[]
  onSaved: () => Promise<void>
}) {
  const saved: GeneralForm | null = data ? generalFormOf(data.settings) : null
  const [form, setForm] = useState<GeneralForm | null>(null)
  const [state, setState] = useState<SaveState>({ kind: 'idle' })
  const [tried, setTried] = useState(false)
  const shown = form ?? saved
  const dirty = !!shown && !!saved && generalChanged(shown, saved)
  const errors = shown && tried ? checkGeneral(shown) : {}
  const editorCheck = prerequisites.find((p) => p.tool === 'editor') ?? null
  const editorLine = editorCheck && shown && editorCheck.command === shown.editor.trim() ? prerequisiteLine(editorCheck) : null
  // v94: only the chosen agent is checked: its line once the choice is saved
  const agentCheck = shown && saved && shown.harness === saved.harness ? (prerequisites.find((p) => p.tool === shown.harness) ?? null) : null
  const agentLine = agentCheck ? prerequisiteLine(agentCheck) : null

  const save = async () => {
    if (!window.mc || !shown || state.kind === 'saving') return
    setTried(true)
    if (Object.keys(checkGeneral(shown)).length) {
      setState({ kind: 'idle' })
      return
    }
    setState({ kind: 'saving' })
    try {
      await window.mc.settings.saveGeneral({ editor: shown.editor.trim(), artifactsDir: shown.artifactsDir.trim(), harness: shown.harness })
      await onSaved()
      setForm(null)
      setTried(false)
      setState({ kind: 'saved', text: 'Saved: the editor and the agent are checked again.' })
    } catch (e) {
      setState({ kind: 'failed', text: errorMessage(e) })
    }
  }
  const edit = (patch: Partial<GeneralForm>) => {
    if (!shown) return
    setForm({ ...shown, ...patch })
    if (state.kind !== 'saving') setState({ kind: 'idle' })
  }

  return (
    <section className="settings-card" aria-labelledby="settings-general">
      <header className="card-band">
        <h2 id="settings-general">General</h2>
        <span className="settings-card-sub">For every repository</span>
      </header>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          void save()
        }}
      >
        <fieldset className="settings-fields" disabled={!!locked || !shown}>
          <Field
            id="general-harness"
            label="Coding agent"
            hint={
              shown?.harness === 'claude-code'
                ? 'What the Agent tabs, new worktrees and Agent review start; only its sessions show. Claude Code asks once to trust each new folder: every new worktree, and its review folder at the first review'
                : 'What the Agent tabs, new worktrees and Agent review start; only its sessions show'
            }
            error={errors.harness}
            after={
              <span className="field-status" role="status">
                {agentLine ? (
                  <>
                    <StatusSticker kind={agentLine.sticker} label={agentLine.status} />
                    <span className={agentLine.tone === 'ok' ? undefined : 'muted'}>{agentLine.title}</span>
                  </>
                ) : (
                  shown && <span className="muted">Checked once saved</span>
                )}
              </span>
            }
          >
            <SegmentedControl
              id="general-harness"
              describedBy="general-harness-hint"
              options={harnessOptions()}
              value={shown?.harness ?? DEFAULT_HARNESS}
              onChange={(harness) => edit({ harness })}
              label="Coding agent"
            />
          </Field>
          <Field
            id="general-editor"
            label="Editor CLI"
            hint="“Open in editor” runs it: a VS Code-family command"
            error={errors.editor}
            after={
              <span className="field-status" role="status">
                {editorLine ? (
                  <>
                    <StatusSticker kind={editorLine.sticker} label={editorLine.status} />
                    <span className={editorLine.tone === 'ok' ? undefined : 'muted'}>{editorLine.title}</span>
                  </>
                ) : (
                  shown && <span className="muted">Checked once saved</span>
                )}
              </span>
            }
          >
            <FieldInput id="general-editor" value={shown?.editor ?? ''} error={errors.editor} onChange={(v) => edit({ editor: v })} placeholder="cursor" />
          </Field>
          <Field id="general-artifacts" label="Artifacts directory" hint="Where the agent saves files for you, in each worktree (the Artifacts tab)" error={errors.artifactsDir}>
            <FieldInput id="general-artifacts" value={shown?.artifactsDir ?? ''} error={errors.artifactsDir} onChange={(v) => edit({ artifactsDir: v })} placeholder="tmp/artifacts" />
          </Field>
        </fieldset>
        <footer className="settings-card-foot">
          <SaveStatus state={state} dirty={dirty} errors={Object.keys(errors).length} />
          <span className="spacer" />
          <Button
            onClick={() => {
              setForm(null)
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
        </footer>
      </form>
    </section>
  )
}

/**
 * v82: the global ⌘K commands, offered everywhere (a repo's own are on its page): each one editable, removable, and
 * Add command; saved together by the card's Save, checked like the backend checks them
 */
function CommandsCard({ data, locked, onSaved }: { data: SettingsData | null; locked: string | null; onSaved: () => Promise<void> }) {
  const saved = data?.settings.commands ?? null
  // The lines as edited; null: as saved (new keys each time the saved list changes)
  const [drafts, setDrafts] = useState<CommandDraft[] | null>(null)
  const [savedDrafts, setSavedDrafts] = useState<{ of: typeof saved; drafts: CommandDraft[] }>({ of: null, drafts: [] })
  if (saved !== savedDrafts.of) setSavedDrafts({ of: saved, drafts: commandDraftsOf(saved ?? []) })
  const [state, setState] = useState<SaveState>({ kind: 'idle' })
  const [tried, setTried] = useState(false)
  const shown = drafts ?? savedDrafts.drafts
  const dirty = !!saved && commandsChanged(saved, shown)
  const errors = tried ? checkCommandDrafts(shown) : {}

  const save = async () => {
    if (!window.mc || !saved || state.kind === 'saving') return
    setTried(true)
    const first = firstCommandError('global-cmd', shown, checkCommandDrafts(shown))
    if (first) {
      setState({ kind: 'idle' })
      document.getElementById(first)?.focus()
      return
    }
    setState({ kind: 'saving' })
    try {
      await window.mc.settings.saveCommands(commandsFromDrafts(shown))
      await onSaved()
      setDrafts(null)
      setTried(false)
      setState({ kind: 'saved', text: 'Saved: ⌘K offers them at once.' })
    } catch (e) {
      setState({ kind: 'failed', text: errorMessage(e) })
    }
  }

  return (
    <section className="settings-card" aria-labelledby="settings-commands" data-card="commands">
      <header className="card-band">
        <h2 id="settings-commands">Commands</h2>
        <span className="settings-card-sub">
          In ⌘K, type <kbd>/</kbd>: offered everywhere. A repo’s own are on its page
        </span>
      </header>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          void save()
        }}
      >
        <fieldset className="settings-fields" disabled={!!locked || !saved}>
          <CommandsEditor
            idPrefix="global-cmd"
            drafts={shown}
            errors={errors}
            onChange={(next) => {
              setDrafts(next)
              if (state.kind !== 'saving') setState({ kind: 'idle' })
            }}
          />
        </fieldset>
        <footer className="settings-card-foot">
          <SaveStatus state={state} dirty={dirty} errors={commandErrorCount(errors)} />
          <span className="spacer" />
          <Button
            onClick={() => {
              setDrafts(null)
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
        </footer>
      </form>
    </section>
  )
}
