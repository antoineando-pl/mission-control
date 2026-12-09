/** "12s", "5m", "3h", "2d" */
export function ago(ms: number | null | undefined, now = Date.now()): string {
  if (!ms) return '—'
  const s = Math.max(0, Math.round((now - ms) / 1000))
  if (s < 60) return `${s}s`
  const m = Math.round(s / 60)
  if (m < 60) return `${m}m`
  const h = Math.round(m / 60)
  if (h < 48) return `${h}h`
  return `${Math.round(h / 24)}d`
}

export { shellQuote } from '../../shared/shell.ts'

/** Error message without Electron's "Error invoking remote method '…': Error:" wrapper. */
export const errorMessage = (e: unknown) =>
  (e instanceof Error ? e.message : String(e)).replace(/^Error invoking remote method '[^']+': (Error: )?/, '')

/** 1536 -> "1.5 KB" */
export function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`
  const units = ['KB', 'MB', 'GB']
  let v = n / 1024
  let i = 0
  while (v >= 1024 && i < units.length - 1) {
    v /= 1024
    i++
  }
  return `${v < 10 ? v.toFixed(1) : Math.round(v)} ${units[i]}`
}

/** "/Users/me/dev/x" -> "~/dev/x", for paths on screen (the full path goes in the title). */
/** First letter upper case: labels are in sentence case */
export const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

export const shortenHome = (path: string) => path.replace(/^\/Users\/[^/]+/, '~')

/**
 * A file path to type into OpenCode's prompt, followed by a space for the rest of the message; quoted when it has
 * spaces (folders named for a human: "QA 1st round"), so where it ends isn't ambiguous.
 */
export const promptPath = (path: string) => (/\s/.test(path) ? `"${path.replace(/"/g, '\\"')}" ` : `${path} `)
