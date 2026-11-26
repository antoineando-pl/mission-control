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
