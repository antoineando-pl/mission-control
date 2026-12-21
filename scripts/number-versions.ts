import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import {
  FRAGMENTS_DIR,
  VERSION_MARKER,
  addedMarkerLines,
  appendEntry,
  bareSubject,
  changelogEntry,
  nextVersion,
  numberLines,
} from './versions.ts'

// Gives each feature that landed on main its version (run by .github/workflows/number-versions.yml on main, in the
// repo's root): for every changelog fragment (`docs/changelog/next/*.md`), oldest first, the next free number goes on
// the lines its commit added with the marker, its entry goes at the changelog's end, the fragment goes, and one
// commit `v<N>: <its subject>` records it. Pushing is the workflow's. `--dry-run` prints what it would number.

const CHANGELOG = 'docs/changelog.md'
const dryRun = process.argv.includes('--dry-run')

const git = (...args: string[]): string =>
  execFileSync('git', args, { encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, env: { ...process.env, TZ: 'Europe/Paris' } })

interface Fragment {
  path: string
  commit: string
  time: number
  date: string
  subject: string
}

const fragments: Fragment[] = git('ls-files', '--', `${FRAGMENTS_DIR}/*.md`)
  .split('\n')
  .filter(Boolean)
  .map((path) => {
    const [commit = '', time = '0', date = '', ...subject] = git(
      'log', '--diff-filter=A', '-1', '--date=format-local:%Y-%m-%d', '--format=%H%x09%ct%x09%cd%x09%s', '--', path,
    ).trim().split('\t')
    return { path, commit, time: Number(time), date, subject: subject.join('\t') }
  })
  .sort((a, b) => a.time - b.time)

if (fragments.length === 0) console.log('No changelog fragment: nothing to number.')

let changelog = readFileSync(CHANGELOG, 'utf8')
for (const fragment of fragments) {
  const version = nextVersion(changelog)
  const parent = git('rev-list', '--parents', '-n', '1', fragment.commit).trim().split(' ')[1]
  const diff = parent ? git('diff', '-U0', '--no-color', '--no-ext-diff', parent, fragment.commit) : ''
  const marked = addedMarkerLines(diff)
  marked.delete(fragment.path)
  console.log(`v${version}: ${fragment.path} (${fragment.commit.slice(0, 7)} ${fragment.subject})`)

  const left: string[] = []
  for (const [file, lines] of marked) {
    if (!existsSync(file)) continue
    const text = readFileSync(file, 'utf8')
    const present = new Set(text.split('\n'))
    if ([...lines].some((l) => !present.has(l))) left.push(file)
    const numbered = numberLines(text, lines, version)
    console.log(`  ${file}: ${lines.size} line${lines.size === 1 ? '' : 's'}`)
    if (!dryRun && numbered !== text) writeFileSync(file, numbered)
  }
  // a line changed again since its commit keeps its marker: said, never guessed
  for (const file of left) console.warn(`  ${file}: ${VERSION_MARKER} left on a line edited since`)

  const entry = changelogEntry(readFileSync(fragment.path, 'utf8'), version, fragment.date)
  changelog = appendEntry(changelog, entry)
  if (dryRun) {
    console.log(entry.replace(/^/gm, '  '))
    continue
  }
  writeFileSync(CHANGELOG, changelog)
  git('rm', '-q', '--', fragment.path)
  git('add', '-A', '--', CHANGELOG, ...[...marked.keys()].filter(existsSync))
  git('commit', '-q', '-m', `v${version}: ${bareSubject(fragment.subject)}`, '-m', `Numbered by scripts/number-versions.ts from ${fragment.commit}.`)
}
