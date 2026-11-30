import type { PrReviewer } from './types.ts'

// "Copy nudge" (v21): a message to paste in Slack when a reviewer is slow, from `config.nudgeTemplate`. Only copied
// to the clipboard: nothing is sent anywhere and nothing changes on GitHub. Pure, tested in test/nudge.test.ts.

const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

/**
 * What to call them: the first word of their GitHub name ("Marie Fontaine" → Marie), else the first part of their
 * login ("marie-fontaine" → Marie, "mfontaine_pl" → Mfontaine); a team by its name.
 */
export function firstName(r: Pick<PrReviewer, 'login' | 'name' | 'kind'>): string {
  if (r.kind === 'team') return r.login
  const fromName = r.name?.trim().split(/\s+/)[0]
  if (fromName) return fromName
  const part = r.login.split(/[-_.]/).find(Boolean) ?? r.login
  return capital(part.toLowerCase())
}

/** How long, in words, for a message: "a few minutes", "3 hours", "1 day", "6 days", "2 weeks", "3 months" */
export function waitedFor(ms: number): string {
  const unit = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`
  const h = Math.floor(ms / 3_600_000)
  if (h < 1) return 'a few minutes'
  if (h < 24) return unit(h, 'hour')
  const d = Math.floor(h / 24)
  if (d < 14) return unit(d, 'day')
  if (d < 60) return unit(Math.floor(d / 7), 'week')
  return unit(Math.floor(d / 30), 'month')
}

export interface NudgeFields {
  first: string
  title: string
  url: string
  number: number
  /** "6 days" */
  age: string
}

/** The template with its {first} {title} {url} {number} {age} filled in; unknown placeholders are left as they are */
export const nudgeMessage = (template: string, fields: NudgeFields): string =>
  template.replace(/\{(first|title|url|number|age)\}/g, (_, k: keyof NudgeFields) => String(fields[k]))

/** The nudge for one reviewer of a PR: waiting since they were asked, else since the PR was opened */
export function nudgeFor(
  template: string,
  reviewer: Pick<PrReviewer, 'login' | 'name' | 'kind' | 'requestedAt'>,
  pr: { title: string; url: string; number: number; createdAt: string },
  now: number,
): string {
  const since = Date.parse(reviewer.requestedAt ?? pr.createdAt)
  return nudgeMessage(template, {
    first: firstName(reviewer),
    title: pr.title,
    url: pr.url,
    number: pr.number,
    age: waitedFor(Number.isNaN(since) ? 0 : Math.max(0, now - since)),
  })
}

/** Who can be nudged: people and teams asked, who haven't approved (bots aren't waited on) */
export const canNudge = (r: Pick<PrReviewer, 'kind' | 'state'>) => r.kind !== 'bot' && r.state !== 'APPROVED'
