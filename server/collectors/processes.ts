import { run } from '../lib/exec.ts'

// The processes on this machine, for the harnesses' readers (server/harness/): a TUI's parent PID ties it to the
// terminal it runs in, its cwd to the worktree. Read-only: `ps` and `lsof`.

export interface ProcessInfo {
  pid: number
  ppid: number
  /** ms since epoch */
  startedAt: number
  args: string[]
}

/** Every process in `ps -o pid=,ppid=,lstart=,args=` output (run with LC_ALL=C TZ=UTC) */
export function parsePs(ps: string): ProcessInfo[] {
  const out: ProcessInfo[] = []
  for (const line of ps.split('\n')) {
    const m = line.trim().match(/^(\d+)\s+(\d+)\s+(\w{3}\s+\w{3}\s+\d+\s+[\d:]+\s+\d{4})\s+(.+)$/)
    if (!m) continue
    const startedAt = Date.parse(`${m[3]!.replace(/\s+/g, ' ')} GMT`)
    out.push({ pid: Number(m[1]), ppid: Number(m[2]), startedAt: Number.isNaN(startedAt) ? 0 : startedAt, args: m[4]!.trim().split(/\s+/) })
  }
  return out
}

/** pid -> cwd, from `lsof -a -d cwd -Fpn -p <pids>` output */
export function parseLsofCwds(lsof: string): Map<number, string> {
  const out = new Map<number, string>()
  let pid: number | null = null
  for (const line of lsof.split('\n')) {
    if (line.startsWith('p')) pid = Number(line.slice(1))
    else if (line.startsWith('n') && pid !== null) out.set(pid, line.slice(1))
  }
  return out
}

/** `ps` of every process, its output as is (empty when it fails) */
export const psOutput = () => run('ps', ['-axo', 'pid=,ppid=,lstart=,args='], { env: { ...process.env, LC_ALL: 'C', TZ: 'UTC' } }).catch(() => '')

/** The cwd of each of `pids` still running */
export async function cwdsOf(pids: number[]): Promise<Map<number, string>> {
  if (!pids.length) return new Map()
  // lsof exits 1 when one of the PIDs is gone
  const lsof = await run('lsof', ['-a', '-d', 'cwd', '-Fpn', '-p', pids.join(',')]).catch((e) => String(e?.stdout ?? ''))
  return parseLsofCwds(lsof)
}
