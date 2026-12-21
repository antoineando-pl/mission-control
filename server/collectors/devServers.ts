// vNEXT: whether each worktree's dev server answers: a TCP connect to its port on localhost (127.0.0.1, then ::1),
// so a server started outside Mission Control shows too, and a booting one (its terminal runs, its port doesn't answer
// yet) is told from a running one. Read-only: it opens a connection and closes it, sending nothing.
import { connect } from 'node:net'
import { mapLimit } from '../lib/exec.ts'

/** Resolves true when something accepts a TCP connection on `host:port` within `timeoutMs` */
export function answers(port: number, host: string, timeoutMs = 400): Promise<boolean> {
  return new Promise((resolve) => {
    const socket = connect({ port, host })
    const done = (ok: boolean) => {
      socket.destroy()
      resolve(ok)
    }
    socket.setTimeout(timeoutMs, () => done(false))
    socket.once('connect', () => done(true))
    socket.once('error', () => done(false))
  })
}

/** Rails binds both; Vite and others may bind only one of them */
export const answersLocally = async (port: number) => (await answers(port, '127.0.0.1')) || answers(port, '::1')

/** The devServers source's pass: whether each worktree's port answers, by path; a worktree with no port yet answers nothing */
export async function collectDevServers(
  worktrees: { path: string; port: number | null }[],
  probe: (port: number) => Promise<boolean> = answersLocally,
): Promise<Map<string, boolean>> {
  const out = await mapLimit(worktrees, 8, async (w): Promise<[string, boolean]> => [w.path, w.port !== null && (await probe(w.port))])
  return new Map(out)
}
