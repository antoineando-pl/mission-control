import { execFile } from 'node:child_process'

/**
 * Runs a command without a shell and resolves with stdout. Rejects with stderr in the message; the
 * error keeps `stdout` for commands that print useful output while exiting non-zero (lsof, ps).
 */
export function run(
  cmd: string,
  args: string[],
  opts: { cwd?: string; env?: NodeJS.ProcessEnv; timeoutMs?: number; input?: string } = {},
): Promise<string> {
  return new Promise((resolve, reject) => {
    const child = execFile(
      cmd,
      args,
      {
        cwd: opts.cwd,
        env: opts.env ?? process.env,
        timeout: opts.timeoutMs ?? 30_000,
        maxBuffer: 32 * 1024 * 1024,
      },
      (error, stdout, stderr) => {
        if (error) {
          const detail = String(stderr).trim() || error.message
          reject(Object.assign(new Error(`${cmd} ${args.slice(0, 2).join(' ')}: ${detail}`), { stdout: String(stdout) }))
        } else {
          resolve(String(stdout))
        }
      },
    )
    // No command run here may wait for input: an interactive prompt gets EOF (after `input`, if given)
    // and fails instead of hanging
    child.stdin?.end(opts.input)
  })
}

/** Like Promise.all over items, with at most `limit` running at once. */
export async function mapLimit<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const results: R[] = new Array(items.length)
  let next = 0
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const i = next++
      results[i] = await fn(items[i]!)
    }
  })
  await Promise.all(workers)
  return results
}

/** Runs what it is given with at most `limit` at once, across every caller holding it */
export type Limiter = <T>(fn: () => Promise<T>) => Promise<T>

/** v70: one limit shared by several callers (every repo's `git status`), queued in order */
export function limiter(limit: number): Limiter {
  let running = 0
  const waiting: (() => void)[] = []
  return async (fn) => {
    if (running < limit) running++
    // A slot is handed over by the run that ends, so a caller arriving meanwhile can't take it too
    else await new Promise<void>((resolve) => waiting.push(resolve))
    try {
      return await fn()
    } finally {
      const next = waiting.shift()
      if (next) next()
      else running--
    }
  }
}
