/**
 * Variables that describe how this app was launched (npm scripts, Electron, vite/dev mode, Mission
 * Control's own settings) or what it runs inside (herdr, an OpenCode or Claude Code session). They must not reach the
 * tools the app starts for the user: `npm start` from a Mission Control terminal would otherwise load the
 * dev URL, and project hooks would think they run under npm in this repo.
 */
const LAUNCH_ENV = /^(npm_|INIT_CWD$|ELECTRON_|VITE|MC_|HERDR_|CLAUDECODE$|CLAUDE_CODE_|OPENCODE$|OPENCODE_TERMINAL$|OPENCODE_CLIENT$)/

/** `base` without the launch variables, except those listed in `keep`. */
export function userEnv(base: NodeJS.ProcessEnv, keep: string[] = []): NodeJS.ProcessEnv {
  return Object.fromEntries(Object.entries(base).filter(([k]) => keep.includes(k) || !LAUNCH_ENV.test(k)))
}
