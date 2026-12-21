import { ArrowCircleUpIcon } from '@phosphor-icons/react/ArrowCircleUp'
import { ArrowSquareOutIcon } from '@phosphor-icons/react/ArrowSquareOut'
import { CodeIcon } from '@phosphor-icons/react/Code'
import { GearSixIcon } from '@phosphor-icons/react/GearSix'
import { GitBranchIcon } from '@phosphor-icons/react/GitBranch'
import { GitPullRequestIcon } from '@phosphor-icons/react/GitPullRequest'
import { MagnifyingGlassIcon } from '@phosphor-icons/react/MagnifyingGlass'
import { PencilSimpleIcon } from '@phosphor-icons/react/PencilSimple'
import { SunIcon } from '@phosphor-icons/react/Sun'
import { TerminalWindowIcon } from '@phosphor-icons/react/TerminalWindow'
import { useEffect, useRef, useState, type KeyboardEvent } from 'react'
import type { Stage } from '../../shared/attention.ts'
import type { PaletteCommand, RepoId, WorktreeRow } from '../../shared/types.ts'
import { parseCommandQuery, type CommandResult, type CommandRun } from '../lib/commands.ts'
import { errorMessage } from '../lib/format.ts'
import { moveActive, searchResults, type GithubRepo, type SearchItem, type SearchTarget } from '../lib/search.ts'
import { Avatar } from './Avatar.tsx'
import { AgentIcon } from './Buttons.tsx'
import { Icon } from './Icon.tsx'
import { Modal } from './Modal.tsx'
import { RepoTag } from './RepoTag.tsx'
import { StageGlyph } from './StageGlyph.tsx'
import { AsteriskSpinner } from './Stickers.tsx'

/** The result's leading mark: a worktree's stage glyph, a review's author, a PR icon for what opens on GitHub */
function Lead({ target, stageOf }: { target: SearchTarget; stageOf: (row: WorktreeRow) => Stage }) {
  if (target.kind === 'worktree') {
    const { row } = target
    if (row.reviewing) return <Avatar login={(row.pr ?? row.closedPr)?.author ?? null} size="sm" />
    return <StageGlyph stage={stageOf(row)} />
  }
  if (target.kind === 'review') return <Avatar login={target.pr.author} size="sm" />
  return <Icon of={target.kind === 'pr' ? GitPullRequestIcon : ArrowSquareOutIcon} size="md" className="search-lead-icon" />
}

/** Where a result opens, in words (right of the result) */
function kindLabel(target: SearchTarget): string {
  if (target.kind === 'worktree') return target.row.reviewing ? 'Reviewing' : target.row.worktree.isMain && !target.row.offBranch ? 'Main checkout' : 'Your work'
  if (target.kind === 'review') return 'Review'
  return 'Open on GitHub'
}

/** The line under the name: PR number, ticket, then the PR title or the branch (whichever the name isn't) */
function detail(item: SearchItem): string {
  const { target } = item
  const rest =
    target.kind === 'worktree'
      ? ((target.row.pr ?? target.row.closedPr)?.title ?? target.row.worktree.branch)
      : target.kind === 'github'
        ? 'Not in your work or reviews'
        : target.pr.headRefName
  return [item.number !== null ? `#${item.number}` : null, item.ticket, rest].filter(Boolean).join(' · ')
}

const isAgent = ({ action: a }: PaletteCommand) =>
  a.kind === 'agent' || (a.kind === 'builtin' && (a.builtin === 'address-issues' || a.builtin === 'agent-review'))

/** v82: a command's leading mark, by what it does (the agent's mark for what the agent does) */
function CommandLead({ command }: { command: PaletteCommand }) {
  const a = command.action
  if (isAgent(command)) return <AgentIcon />
  const of =
    a.kind === 'url'
      ? ArrowSquareOutIcon
      : a.kind === 'terminal'
        ? TerminalWindowIcon
        : a.kind === 'worktree'
          ? GitBranchIcon
          : a.kind === 'builtin' && a.builtin === 'wake-review-app'
            ? SunIcon
            : a.kind === 'builtin' && a.builtin === 'open-editor'
              ? CodeIcon
              : a.kind === 'builtin' && a.builtin === 'rebuild-app'
                ? ArrowCircleUpIcon
                : a.kind === 'builtin' && a.builtin === 'rename-worktree'
                  ? PencilSimpleIcon
                  : GearSixIcon
  return <Icon of={of} size="md" className="search-lead-icon" />
}

/** v82: what a command does, in a word (right of it) */
function commandKind({ action: a }: PaletteCommand): string {
  if (a.kind === 'url') return 'Opens a link'
  if (a.kind === 'terminal') return 'Terminal'
  if (a.kind === 'worktree') return 'New worktree'
  if (a.kind === 'agent') return 'Agent'
  switch (a.builtin) {
    case 'wake-review-app':
      return 'Review app'
    case 'open-editor':
      return 'Editor'
    case 'settings':
      return 'Settings'
    case 'rebuild-app':
      return 'Mission Control'
    case 'rename-worktree':
      return 'Worktree'
    default:
      return 'Agent'
  }
}

/**
 * ⌘K (v52): a Spotlight-like search over your worktrees, reviews and PRs (web/lib/search.ts). ↑ ↓ or Tab ⇧Tab move
 * through the results (wrapping around), Enter or a click opens one, Esc or a click outside closes it. v75: every
 * repo's, each result with its repo's tag while more than one is set up (`repoName` gives null with one).
 */
export function SearchPalette({
  items,
  githubRepos,
  openRepo,
  repoName,
  stageOf,
  onPick,
  commands,
  onRun,
  onCancel,
}: {
  items: SearchItem[]
  /** The repos a PR number can be opened on GitHub in */
  githubRepos: GithubRepo[]
  /** The open worktree's or review's repo: its items first when scores tie, its GitHub result first */
  openRepo: RepoId | null
  /** A repo's tag, null for none */
  repoName: (id: RepoId) => string | null
  stageOf: (row: WorktreeRow) => Stage
  onPick: (target: SearchTarget) => void
  /** v82: the commands for a query starting with "/" (web/lib/commands.ts) */
  commands: (query: string) => CommandResult[]
  /** v82: runs a command; resolves once done (a new worktree: created), rejects with what to show */
  onRun: (run: CommandRun) => Promise<void>
  onCancel: () => void
}) {
  const [query, setQuery] = useState('')
  const [active, setActive] = useState(0)
  // v82: the command running (a new worktree takes seconds), and why the last one failed
  const [running, setRunning] = useState<string | null>(null)
  const [runError, setRunError] = useState<string | null>(null)
  const list = useRef<HTMLUListElement>(null)
  const parsed = parseCommandQuery(query)
  const commandList = parsed ? commands(query) : []
  const results = parsed ? [] : searchResults(items, query, githubRepos, openRepo)
  const count = parsed ? commandList.length : results.length
  const shown = count ? Math.min(active, count - 1) : -1
  const optionId = (i: number) => `search-option-${i}`
  const activeCommand = parsed && shown >= 0 ? commandList[shown]! : null

  const type = (text: string) => {
    setQuery(text)
    setActive(0)
    setRunError(null)
  }
  /** Fills in the command's name, for what comes after it */
  const complete = (r: CommandResult) => type(`/${r.command.name} `)
  const run = async (r: CommandResult, todo: CommandRun | null) => {
    if (!todo || running) return
    setRunning(r.key)
    setRunError(null)
    try {
      await onRun(todo)
    } catch (e) {
      setRunError(errorMessage(e))
    } finally {
      setRunning(null)
    }
  }
  /** Enter on a command: runs it, or completes its name when it needs something typed after it */
  const enter = (r: CommandResult, alt: boolean) => {
    if (alt) return void run(r, r.alt)
    if (r.state === 'ready') return void run(r, r.run)
    if (r.state === 'needs-arg' && !(parsed?.spaced && parsed.name === r.command.name)) complete(r)
  }

  useEffect(() => {
    if (shown >= 0) list.current?.querySelector(`#${optionId(shown)}`)?.scrollIntoView({ block: 'nearest' })
  }, [shown])

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (running) return e.preventDefault()
    // In "/" mode Tab completes the command's name (then moves on, once it is complete)
    if (activeCommand && e.key === 'Tab' && !e.shiftKey && !(parsed!.spaced && parsed!.name === activeCommand.command.name)) {
      e.preventDefault()
      return complete(activeCommand)
    }
    if (activeCommand && e.key === 'Enter' && !e.nativeEvent.isComposing) {
      e.preventDefault()
      return enter(activeCommand, e.metaKey)
    }
    const step = e.key === 'ArrowDown' || (e.key === 'Tab' && !e.shiftKey) ? 1 : e.key === 'ArrowUp' || (e.key === 'Tab' && e.shiftKey) ? -1 : 0
    if (step && !e.metaKey && !e.ctrlKey && !e.altKey) {
      e.preventDefault()
      setActive(moveActive(count, shown, step))
    } else if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
      e.preventDefault()
      if (shown >= 0) onPick(results[shown]!.target)
    }
  }

  return (
    <Modal busy={!!running} onCancel={onCancel}>
      <div className="modal search-palette" role="dialog" aria-modal="true" aria-label="Search">
        <div className="search-field">
          <Icon of={MagnifyingGlassIcon} size="lg" />
          <input
            autoFocus
            type="text"
            role="combobox"
            aria-expanded="true"
            aria-controls="search-results"
            aria-autocomplete="list"
            aria-activedescendant={shown >= 0 ? optionId(shown) : undefined}
            aria-label="Search a PR number, a Linear ticket or a worktree, or type / for commands"
            placeholder="PR number, Linear ticket, worktree… or / for commands"
            spellCheck={false}
            autoComplete="off"
            readOnly={!!running}
            className={parsed ? 'is-command' : undefined}
            value={query}
            onChange={(e) => type(e.target.value)}
            onKeyDown={onKeyDown}
          />
        </div>
        {runError && (
          <div className="banner palette-banner" role="alert">
            {runError}
          </div>
        )}
        {parsed ? (
          <ul ref={list} id="search-results" className="search-results" role="listbox" aria-label="Commands" aria-busy={!!running || undefined}>
            {commandList.map((r, i) => {
              const busy = running === r.key
              return (
                <li
                  key={r.key}
                  id={optionId(i)}
                  role="option"
                  aria-selected={i === shown}
                  aria-disabled={r.state === 'off' || undefined}
                  className={`search-result is-command ${i === shown ? 'active' : ''} ${r.state === 'off' ? 'disabled' : ''} ${busy ? 'busy' : ''} ${running && !busy ? 'dimmed' : ''}`}
                  onMouseDown={(e) => e.preventDefault()}
                  onMouseMove={() => !running && i !== shown && setActive(i)}
                  onClick={(e) => enter(r, e.metaKey)}
                  title={r.run?.kind === 'url' ? r.run.url : undefined}
                >
                  <span className="search-lead">{busy ? <AsteriskSpinner label="Running" /> : <CommandLead command={r.command} />}</span>
                  <span className="search-text">
                    <span className="search-name">
                      <span className="cmd-name">/{r.command.name}</span>
                      {/* A PR number is only worth saying while none is known */}
                      {r.argHint && (r.argHint !== '[PR]' || r.state !== 'ready') && <span className="cmd-arg">{r.argHint}</span>}
                    </span>
                    <span className="search-detail">{busy && r.run?.kind === 'worktree' ? `Creating ${r.run.branch}…` : r.detail}</span>
                  </span>
                  {/* Its repo where it says something: a repo's own command, which repo a new worktree goes in, a PR of another repo */}
                  {r.repo && repoName(r.repo) && (r.owner || r.command.action.kind === 'worktree' || r.repo !== openRepo) && <RepoTag name={repoName(r.repo)!} />}
                  <span className={`search-kind ${isAgent(r.command) ? 'is-agent' : ''}`}>{commandKind(r.command)}</span>
                </li>
              )
            })}
          </ul>
        ) : (
          <ul ref={list} id="search-results" className="search-results" role="listbox" aria-label="Results">
            {results.map((item, i) => (
              <li
                key={item.key}
                id={optionId(i)}
                role="option"
                aria-selected={i === shown}
                className={`search-result ${i === shown ? 'active' : ''}`}
                // The focus stays in the field: the keys keep working after a click elsewhere in the list
                onMouseDown={(e) => e.preventDefault()}
                onMouseMove={() => i !== shown && setActive(i)}
                onClick={() => onPick(item.target)}
              >
                <span className="search-lead">
                  <Lead target={item.target} stageOf={stageOf} />
                </span>
                <span className="search-text">
                  <span className="search-name">{item.name}</span>
                  <span className="search-detail">{detail(item)}</span>
                </span>
                {repoName(item.repo) && <RepoTag name={repoName(item.repo)!} />}
                <span className={`search-kind ${item.target.kind === 'review' || (item.target.kind === 'worktree' && item.target.row.reviewing) ? 'is-review' : ''}`}>
                  {kindLabel(item.target)}
                </span>
              </li>
            ))}
          </ul>
        )}
        {parsed && !commandList.length && (
          <p className="search-empty">{parsed.name ? `No command /${parsed.name} here: Settings lists them, to add one` : 'No command applies here: Settings lists them'}</p>
        )}
        {!parsed && !results.length && <p className="search-empty">No worktree, review or PR matches “{query.trim()}”</p>}
        {running ? (
          <footer className="search-hints" role="status">
            <span>{activeCommand?.run?.kind === 'worktree' ? 'Creating the worktree, then starting the agent in it…' : 'Running…'}</span>
          </footer>
        ) : parsed ? (
          <footer className="search-hints" aria-hidden="true">
            <span>
              <kbd>↑</kbd>
              <kbd>↓</kbd> to move
            </span>
            <span>
              <kbd>Tab</kbd> to complete
            </span>
            <span>
              <kbd>↵</kbd> to run
            </span>
            {activeCommand?.alt && (
              <span>
                <kbd>⌘</kbd>
                <kbd>↵</kbd> to edit first
              </span>
            )}
            <span>
              <kbd>esc</kbd> to close
            </span>
          </footer>
        ) : (
          <footer className="search-hints" aria-hidden="true">
            <span>
              <kbd>↑</kbd>
              <kbd>↓</kbd> or <kbd>Tab</kbd> to move
            </span>
            <span>
              <kbd>↵</kbd> to open
            </span>
            <span>
              <kbd>/</kbd> for commands
            </span>
            <span>
              <kbd>esc</kbd> to close
            </span>
          </footer>
        )}
      </div>
    </Modal>
  )
}
