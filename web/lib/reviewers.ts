import { reviewerOf } from '../../shared/rerequest.ts'
import type { PrReviewer, ReviewerCandidate, ReviewerCandidates, ReviewerRef } from '../../shared/types.ts'
import { ago } from './format.ts'

// The summary card's Reviewers topic in words (v21; v110 a topic, components/PrReviewers.tsx). Pure:
// test/reviewers.test.ts.

const time = (iso: string | null) => {
  const t = iso ? Date.parse(iso) : NaN
  return Number.isNaN(t) ? null : t
}

/** v110: "0 of 2 approvals", "1 of 2 approvals", "2 approved", "nobody approved yet" (bots never count) */
export function approvalsLine(reviewers: Pick<PrReviewer, 'kind' | 'state'>[], required: number | null): string {
  const approved = reviewers.filter((r) => r.kind === 'user' && r.state === 'APPROVED').length
  if (required) return `${approved} of ${required} approval${required === 1 ? '' : 's'}`
  return approved ? `${approved} approved` : 'nobody approved yet'
}

/** When review was first asked of a person or a team (bots aren't asked), or null */
export function firstAskedOf(reviewers: Pick<PrReviewer, 'kind' | 'requestedAt'>[]): number | null {
  return reviewers
    .filter((r) => r.kind !== 'bot')
    .map((r) => time(r.requestedAt))
    .filter((t): t is number => t !== null)
    .reduce<number | null>((a, b) => (a === null || b < a ? b : a), null)
}

/** When: "25m ago", "asked 6d ago", "asked again 2d ago" (v110: who they are, team or bot, is said where they're named) */
export function whenOf(r: Pick<PrReviewer, 'reviewedAt' | 'requestedAt' | 'requested'>, now: number): string {
  const reviewed = time(r.reviewedAt)
  const asked = time(r.requestedAt)
  const parts: string[] = []
  if (reviewed !== null) parts.push(`${ago(reviewed, now)} ago`)
  // Asked (again) after their review, or never reviewed
  if (asked !== null && (reviewed === null || (r.requested && asked > reviewed))) parts.push(`${reviewed === null ? 'asked' : 'asked again'} ${ago(asked, now)} ago`)
  return parts.join(' · ')
}

/** v119: the "code owner" tag's tooltip: what makes them one, and whether the base's rules need their approval */
export function codeOwnerTitle(required: boolean): string {
  return `Code owner: owns files this PR changes (CODEOWNERS)${required ? ". The base branch's rules need a code owner's approval to merge" : ''}`
}

/** v119: a draft's code owner, neither asked nor reviewed: GitHub asks them once it is ready */
export const asksWhenReady = (r: Pick<PrReviewer, 'requested' | 'state'>) => !r.requested && !r.state

/** v111: one line of the Reviewers picker: someone to ask (`asked` false) or whose request to take back */
export interface PickerOption {
  key: string
  ref: ReviewerRef
  name: string
  /** Under the name: their login, a team's "team", why GitHub suggests them */
  hint: string | null
  asked: boolean
}

export interface PickerSection {
  label: string
  options: PickerOption[]
}

const matches = (text: string, q: string) => text.toLowerCase().includes(q)

/**
 * v111: what the Reviewers picker lists. Without a search: who is asked now (ticked, a click takes it back), then
 * GitHub's suggestions, then people; with one: who is asked and matches it, then the people and the teams GitHub
 * found. Each person or team once, at its first place; never the PR's author, nor bots. A team asked but without its
 * slug read can't be told to GitHub, so it isn't listed.
 */
export function pickerSections(
  reviewers: PrReviewer[],
  candidates: ReviewerCandidates | null,
  query: string,
  author: string,
): PickerSection[] {
  const q = query.trim().toLowerCase()
  const seen = new Set<string>([`user:${author.toLowerCase()}`])
  const option = (ref: ReviewerRef, name: string | null, hint: string | null): PickerOption | null => {
    const key = `${ref.kind}:${ref.login.toLowerCase()}`
    if (seen.has(key)) return null
    seen.add(key)
    return { key, ref, name: name || ref.login, hint, asked: !!reviewerOf(reviewers, ref)?.requested }
  }
  const asked = reviewers
    .filter((r) => r.requested && r.kind !== 'bot' && (r.kind === 'user' || r.slug))
    .filter((r) => !q || matches(r.login, q) || matches(r.name ?? '', q))
    .map((r) => option({ kind: r.kind as 'user' | 'team', login: r.kind === 'team' ? r.slug! : r.login }, r.name ?? r.login, r.kind === 'team' ? 'team' : r.name ? r.login : null))
  const of = (list: ReviewerCandidate[] | undefined) =>
    (list ?? []).map((c) => option(c, c.name, c.reason ?? (c.kind === 'team' ? 'team' : c.name ? c.login : null)))
  const sections: [string, (PickerOption | null)[]][] = q
    ? [
        ['Asked', asked],
        ['People', of(candidates?.users)],
        ['Teams', of(candidates?.teams)],
      ]
    : [
        ['Asked', asked],
        ['Suggested by GitHub', of(candidates?.suggested)],
        ['People', of(candidates?.users)],
      ]
  return sections
    .map(([label, options]) => ({ label, options: options.filter((o): o is PickerOption => !!o) }))
    .filter((s) => s.options.length > 0)
}
