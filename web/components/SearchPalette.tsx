import { ArrowSquareOutIcon } from '@phosphor-icons/react/ArrowSquareOut'
import { GitPullRequestIcon } from '@phosphor-icons/react/GitPullRequest'
import { MagnifyingGlassIcon } from '@phosphor-icons/react/MagnifyingGlass'
import { useEffect, useRef, useState, type KeyboardEvent } from 'react'
import type { Stage } from '../../shared/attention.ts'
import type { RepoId, WorktreeRow } from '../../shared/types.ts'
import { moveActive, searchResults, type GithubRepo, type SearchItem, type SearchTarget } from '../lib/search.ts'
import { Avatar } from './Avatar.tsx'
import { Icon } from './Icon.tsx'
import { Modal } from './Modal.tsx'
import { RepoTag } from './RepoTag.tsx'
import { StageGlyph } from './StageGlyph.tsx'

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
  onCancel: () => void
}) {
  const [query, setQuery] = useState('')
  const [active, setActive] = useState(0)
  const list = useRef<HTMLUListElement>(null)
  const results = searchResults(items, query, githubRepos, openRepo)
  const shown = results.length ? Math.min(active, results.length - 1) : -1
  const optionId = (i: number) => `search-option-${i}`

  useEffect(() => {
    if (shown >= 0) list.current?.querySelector(`#${optionId(shown)}`)?.scrollIntoView({ block: 'nearest' })
  }, [shown])

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    const step = e.key === 'ArrowDown' || (e.key === 'Tab' && !e.shiftKey) ? 1 : e.key === 'ArrowUp' || (e.key === 'Tab' && e.shiftKey) ? -1 : 0
    if (step && !e.metaKey && !e.ctrlKey && !e.altKey) {
      e.preventDefault()
      setActive(moveActive(results.length, shown, step))
    } else if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
      e.preventDefault()
      if (shown >= 0) onPick(results[shown]!.target)
    }
  }

  return (
    <Modal busy={false} onCancel={onCancel}>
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
            aria-label="Search a PR number, a Linear ticket or a worktree"
            placeholder="PR number, Linear ticket, worktree…"
            spellCheck={false}
            autoComplete="off"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value)
              setActive(0)
            }}
            onKeyDown={onKeyDown}
          />
        </div>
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
        {!results.length && <p className="search-empty">No worktree, review or PR matches “{query.trim()}”</p>}
        <footer className="search-hints" aria-hidden="true">
          <span>
            <kbd>↑</kbd>
            <kbd>↓</kbd> or <kbd>Tab</kbd> to move
          </span>
          <span>
            <kbd>↵</kbd> to open
          </span>
          <span>
            <kbd>esc</kbd> to close
          </span>
        </footer>
      </div>
    </Modal>
  )
}
