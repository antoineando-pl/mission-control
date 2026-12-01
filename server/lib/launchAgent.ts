import { basename, join } from 'node:path'

// The launchd agent that starts ptyd at login (v29, `npm run ptyd:login`). Pure: the plist and the parsing of
// `launchctl print`; scripts/ptyd-login.ts writes, loads and inspects it. Optional: without it the app still starts
// the daemon when its socket doesn't answer.

const BASE_LABEL = 'com.mission-control.ptyd'

/** The agent's label: one per daemon, so an isolated MC_HOME (tests) never touches the user's agent */
export const agentLabel = (env: NodeJS.ProcessEnv = process.env) =>
  env.MC_HOME ? `${BASE_LABEL}.${basename(env.MC_HOME).replace(/[^A-Za-z0-9-]/g, '-')}` : BASE_LABEL

export const agentPlistPath = (home: string, label: string) => join(home, 'Library/LaunchAgents', `${label}.plist`)

const xml = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

export interface AgentSpec {
  label: string
  /** The user's login shell, the one ptyd starts terminals with (`SHELL`) */
  shell: string
  /** Absolute path of node: launchd's PATH has no version manager's */
  node: string
  /** This checkout, where ptyd/index.ts is */
  projectRoot: string
  log: string
  /**
   * Added to launchd's bare environment, as captured at install: PATH, LANG (launchd sets none; terminals need UTF-8),
   * MC_HOME. Terminals are login shells, so the profile does the rest
   */
  env: Record<string, string>
}

/**
 * The agent: runs ptyd once at login (RunAtLoad), never again on its own (no KeepAlive: the app restarts a daemon
 * that died, as without the agent). ptyd exits at once when another daemon answers, so loading it while one runs
 * changes nothing. Interactive: a terminal host must not be throttled like a background job. node runs directly, not
 * through `$SHELL -l -c`: macOS refuses ~/Documents to a /bin/zsh launchd starts (the profile's `source` of a file
 * there failed), while node, which holds that access, passes it to the terminals it hosts.
 */
export function agentPlist(spec: AgentSpec): string {
  const env = { SHELL: spec.shell, ...spec.env }
  const str = (s: string) => `<string>${xml(s)}</string>`
  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key>
  ${str(spec.label)}
  <key>ProgramArguments</key>
  <array>
    ${[spec.node, join(spec.projectRoot, 'ptyd/index.ts')].map(str).join('\n    ')}
  </array>
  <key>WorkingDirectory</key>
  ${str(spec.projectRoot)}
  <key>EnvironmentVariables</key>
  <dict>
${Object.entries(env)
  .map(([k, v]) => `    <key>${xml(k)}</key>\n    ${str(v)}`)
  .join('\n')}
  </dict>
  <key>RunAtLoad</key>
  <true/>
  <key>ProcessType</key>
  ${str('Interactive')}
  <key>AbandonProcessGroup</key>
  <true/>
  <key>StandardOutPath</key>
  ${str(spec.log)}
  <key>StandardErrorPath</key>
  ${str(spec.log)}
</dict>
</plist>
`
}

/** What `launchctl print gui/<uid>/<label>` says of a loaded agent: its state and the PID it runs, if any */
export function parseLaunchctlPrint(out: string): { state: string | null; pid: number | null } {
  const state = /^\s*state = (.+)$/m.exec(out)?.[1]?.trim() ?? null
  const pid = /^\s*pid = (\d+)$/m.exec(out)?.[1]
  return { state, pid: pid ? Number(pid) : null }
}
