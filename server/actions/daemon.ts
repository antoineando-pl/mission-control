// v103: Settings' Terminal daemon card's Restart, on the user's click (docs/actions.md): stops the daemon the app is
// connected to, by its pid. electron/ptyd.ts (`PtydConnection.restart`) records the tabs first, and its reconnect
// starts the new daemon, which reopens them (v90). ptyd itself is not asked anything new.
import { run } from '../lib/exec.ts'

/** Whether a process with this pid exists */
export function isAlive(pid: number): boolean {
  try {
    process.kill(pid, 0)
    return true
  } catch (e) {
    return (e as NodeJS.ErrnoException).code === 'EPERM'
  }
}

/**
 * Stops a daemon: SIGTERM (ptyd closes its terminals, removes its socket and exits), then SIGKILL if it is still
 * there after `graceMs`. Resolves once it is gone; rejects if even SIGKILL didn't end it.
 */
export async function stopDaemon(pid: number, graceMs = 3_000): Promise<void> {
  const gone = async (ms: number) => {
    const deadline = Date.now() + ms
    while (isAlive(pid)) {
      if (Date.now() > deadline) return false
      await new Promise((r) => setTimeout(r, 50))
    }
    return true
  }
  if (!isAlive(pid)) return
  process.kill(pid, 'SIGTERM')
  if ((await gone(graceMs)) || (await isZombie(pid))) return
  process.kill(pid, 'SIGKILL')
  if (!(await gone(2_000)) && !(await isZombie(pid))) throw new Error(`the terminal daemon (pid ${pid}) didn't stop`)
}

/** An exited process its parent hasn't reaped yet (the app started the daemon): gone, though `kill -0` still finds it */
async function isZombie(pid: number): Promise<boolean> {
  try {
    return (await run('ps', ['-o', 'stat=', '-p', String(pid)], { timeoutMs: 5_000 })).trim().startsWith('Z')
  } catch {
    return false
  }
}
