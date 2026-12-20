import { useRef, useState } from 'react'
import type { RepoId } from '../../shared/types.ts'
import { folderFor } from '../../shared/worktrees.ts'
import { useBlocked } from '../hooks/usePrerequisites.ts'
import { errorMessage, shortenHome } from '../lib/format.ts'
import { blockedTitle } from '../lib/prerequisites.ts'
import { Button } from './Buttons.tsx'
import { Modal } from './Modal.tsx'
import { RepoTag } from './RepoTag.tsx'
import { SegmentedControl } from './SegmentedControl.tsx'

/** What the dialog shows of a repo it can create in (WorktreeDialogs' `newWorktreeRepos`) */
export interface NewWorktreeRepo {
  id: RepoId
  /** Its name in Mission Control (the choice, the tag) */
  name: string
  path: string
  /** Its main checkout's folder name, which new worktree folders start with */
  repoName: string
  defaultBranch: string
  branchPrefix: string
  setupCommand: string | null
  /** v85: its after-create hook, run once the worktree is made; null: none */
  afterCreate: string | null
  ticketKey: string | null
}

export interface NewWorktreeForm {
  branch: string
  folder: string
  base: string
  prompt: string
  setup: boolean
  /** The repo's setup command, run in the second tab when `setup` is ticked; null: the repo has none */
  setupCommand: string | null
  /** Set when the worktree is for an existing PR: its branch is fetched and checked out as is */
  pr?: number
}

/** v82: what ⌘K's /wt filled in (⌘↵, "edit first") */
export interface NewWorktreeInitial {
  branch: string
  prompt: string
}

/** The open PR a worktree is created for (from "Open PRs without a worktree"). */
export interface PrForWorktree {
  number: number
  title: string
  headRefName: string
}

/** The most common "<prefix>/" among existing branches, to prefill new branch names. */
export function commonPrefix(branches: (string | null)[]): string {
  const counts = new Map<string, number>()
  for (const b of branches) {
    const m = b?.match(/^([^/]+\/)/)
    if (m) counts.set(m[1]!, (counts.get(m[1]!) ?? 0) + 1)
  }
  return [...counts].sort((a, b) => b[1] - a[1])[0]?.[0] ?? ''
}

/**
 * v75: the form once another repo is picked: its branch prefix replaces the branch while the branch is only the last
 * repo's prefix (else what was typed stays), its setup tab is its own (ticked when it has one)
 */
export function formForRepo(
  form: NewWorktreeForm,
  from: Pick<NewWorktreeRepo, 'branchPrefix'>,
  to: Pick<NewWorktreeRepo, 'branchPrefix' | 'setupCommand'>,
): NewWorktreeForm {
  return {
    ...form,
    branch: form.branch === from.branchPrefix ? to.branchPrefix : form.branch,
    setup: to.setupCommand !== null,
    setupCommand: to.setupCommand,
  }
}

/**
 * Form to create a worktree (v85: with git, then the repo's after-create hook; v95: it waits for git alone, the hook and
 * the tabs run in the background), then open opencode (and setup) terminals in it. With `pr`, the
 * worktree checks out that PR's existing branch: the branch is fixed and there is no base to pick. `setupCommand`
 * (the repo's setup tab, null: none) and `ticketKey` (its Linear key, for the branch's placeholder) come from the
 * repo's settings. v75: with more than one repo and no `pr`, a repo choice on top (`initialRepo` first, see
 * `defaultRepo`); the branch prefix, folder, base, setup and placeholder follow the repo chosen. A PR's worktree goes in
 * the PR's repo, named in a tag next to the title.
 */
export function NewWorktreeDialog({
  repos,
  initialRepo,
  pr,
  initial,
  onCreate,
  onCancel,
}: {
  /** The repos it can create in, in the settings' order (with one, nothing about repos shows) */
  repos: NewWorktreeRepo[]
  initialRepo: RepoId
  pr?: PrForWorktree
  /** v82: the branch and prompt to start from (⌘K's /wt), without a `pr` */
  initial?: NewWorktreeInitial
  /** Resolves when done; rejects with the message to show */
  onCreate: (repo: RepoId, form: NewWorktreeForm) => Promise<void>
  onCancel: () => void
}) {
  const [repoId, setRepoId] = useState(initialRepo)
  const repo = repos.find((r) => r.id === repoId) ?? repos[0]!
  const { repoName, defaultBranch, branchPrefix, setupCommand, afterCreate, ticketKey } = repo
  const choose = !pr && repos.length > 1
  const [form, setForm] = useState<NewWorktreeForm>({
    branch: pr?.headRefName ?? (initial?.branch || branchPrefix),
    folder: '',
    base: '',
    prompt: initial?.prompt ?? '',
    setup: setupCommand !== null,
    setupCommand,
    pr: pr?.number,
  })
  // The folder follows the branch until edited by hand
  const [folderEdited, setFolderEdited] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const folder = folderEdited ? form.folder : folderFor(repoName, form.branch)

  /** Another repo: its prefix replaces the branch while it is only the last one's, its setup tab its own */
  const pickRepo = (id: RepoId) => {
    const next = repos.find((r) => r.id === id)
    if (!next || id === repoId) return
    setRepoId(id)
    setForm(formForRepo(form, repo, next))
    setError(null)
  }

  // v72: off while its tool (v85: git) is missing (Settings › Prerequisites)
  const blocked = useBlocked('new-worktree')
  const canCreate = !busy && !blocked && !!form.branch.trim() && (!!pr || form.branch !== branchPrefix)
  // Guards every way in (button, Enter, Cmd+Enter in the prompt) and two key presses before a re-render
  const submitting = useRef(false)
  const submit = async () => {
    if (!canCreate || submitting.current) return
    submitting.current = true
    setBusy(true)
    setError(null)
    try {
      await onCreate(repo.id, { ...form, folder })
    } catch (e) {
      setError(errorMessage(e))
      setBusy(false)
      submitting.current = false
    }
  }

  return (
    <Modal busy={busy} onCancel={onCancel}>
      <form
        className="modal new-worktree-dialog"
        onSubmit={(e) => {
          e.preventDefault()
          void submit()
        }}
      >
        <h2>
          {pr ? `Worktree for PR #${pr.number}` : 'New worktree'}
          {pr && repos.length > 1 && <RepoTag name={repo.name} />}
        </h2>
        {pr && <p className="modal-subtitle">{pr.title}</p>}
        {choose && (
          <div className="modal-field">
            <span>Repository</span>
            <SegmentedControl
              options={repos.map((r) => ({ value: r.id, label: r.name, title: shortenHome(r.path) }))}
              value={repo.id}
              onChange={pickRepo}
              label="Repository"
            />
          </div>
        )}
        <label>
          Branch
          <input
            autoFocus={!pr}
            readOnly={!!pr}
            title={pr ? "The PR's branch, checked out as is" : undefined}
            value={form.branch}
            onChange={(e) => setForm({ ...form, branch: e.target.value })}
            placeholder={`${branchPrefix}${ticketKey ? `${ticketKey}-1234-` : ''}short-description`}
            spellCheck={false}
          />
        </label>
        <label>
          Folder
          <input
            value={folder}
            onChange={(e) => {
              setFolderEdited(true)
              setForm({ ...form, folder: e.target.value })
            }}
            placeholder={`${repoName}.short-description`}
            spellCheck={false}
          />
          <span className="hint">Next to the main checkout.</span>
        </label>
        {!pr && (
          <label>
            Base
            <input
              value={form.base}
              onChange={(e) => setForm({ ...form, base: e.target.value })}
              placeholder={defaultBranch}
              spellCheck={false}
            />
          </label>
        )}
        <label>
          Agent prompt <span className="faint">(optional)</span>
          <textarea
            autoFocus={!!pr}
            value={form.prompt}
            onChange={(e) => setForm({ ...form, prompt: e.target.value })}
            rows={4}
            placeholder="What should the agent start working on?"
            onKeyDown={(e) => {
              if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
                e.preventDefault()
                void submit()
              }
            }}
          />
        </label>
        {setupCommand !== null && (
          <label className="check">
            <input type="checkbox" checked={form.setup} onChange={(e) => setForm({ ...form, setup: e.target.checked })} />
            Run setup in a second tab (<code>{setupCommand}</code>)
          </label>
        )}
        {error && <div className="banner">{error}</div>}
        <div className="modal-actions">
          {blocked ? (
            <span className="hint bad">{blockedTitle(blocked, 'Create')}</span>
          ) : (
            <span className="hint">
              {pr ? "Fetches the PR's branch, then runs " : 'Runs '}
              <code>git worktree add</code>
              {afterCreate && (
                <>
                  , then <code>{afterCreate}</code> in the background
                </>
              )}
              .
            </span>
          )}
          <div className="spacer" />
          <button type="button" onClick={onCancel} disabled={busy}>
            Cancel
          </button>
          <Button type="submit" variant="primary" busy={busy} busyLabel="Creating…" disabled={!canCreate} title={blocked ? blockedTitle(blocked, 'Create') : undefined}>
            Create
          </Button>
        </div>
      </form>
    </Modal>
  )
}
