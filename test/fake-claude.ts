import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { projectDir } from '../server/harness/claude-code/transcript.ts'

// A fake Claude Code for the tests: a `claude` program that prints a JSON fixture for `agents --json` and a version
// for `--version`, logging every call (to check nothing else runs), and a config directory of its own with synthetic
// session files and transcripts. Nothing reads the user's real ~/.claude.

export interface FakeClaude {
  /** The fake program (`MC_CLAUDE_BIN` / `config.claudeBin`) */
  bin: string
  /** Its config directory (`MC_CLAUDE_CONFIG_DIR` / `config.claudeConfigDir`) */
  configDir: string
  /** What `claude agents --json` prints next */
  setAgents(agents: unknown[] | string): void
  /** Writes a live session's file, `sessions/<pid>.json` */
  sessionFile(pid: number, data: Record<string, unknown>): void
  /** Writes a session's transcript (one JSON entry per line, or raw lines) under `cwd`'s project folder; its path */
  transcript(cwd: string, sessionId: string, lines: (Record<string, unknown> | string)[]): string
  /** Writes a subagent transcript of a session */
  subagent(cwd: string, sessionId: string, agentId: string): string
  /** Every argument list it was run with */
  calls(): string[][]
  /** The environment variable it saw `CLAUDE_CONFIG_DIR` as, at its last run ('' when unset) */
  lastConfigDir(): string
  close(): void
}

export function startFakeClaude(): FakeClaude {
  const root = mkdtempSync(join(tmpdir(), 'mc-fake-claude-'))
  const configDir = join(root, 'config')
  mkdirSync(join(configDir, 'sessions'), { recursive: true })
  mkdirSync(join(configDir, 'projects'), { recursive: true })
  const agentsFile = join(root, 'agents.json')
  const log = join(root, 'calls.log')
  const envLog = join(root, 'env.log')
  writeFileSync(agentsFile, '[]')
  const bin = join(root, 'claude')
  writeFileSync(
    bin,
    [
      '#!/bin/sh',
      `printf '%s\\n' "$*" >> '${log}'`,
      `printf '%s' "$CLAUDE_CONFIG_DIR" > '${envLog}'`,
      'if [ "$1" = "--version" ]; then echo "2.1.352 (Claude Code)"; exit 0; fi',
      `if [ "$1" = "agents" ] && [ "$2" = "--json" ]; then cat '${agentsFile}'; exit 0; fi`,
      'echo "fake claude: not a read-only call" >&2',
      'exit 2',
      '',
    ].join('\n'),
  )
  chmodSync(bin, 0o755)
  const write = (path: string, lines: (Record<string, unknown> | string)[]) => {
    writeFileSync(path, lines.map((l) => (typeof l === 'string' ? l : JSON.stringify(l))).join('\n') + '\n')
    return path
  }
  return {
    bin,
    configDir,
    setAgents: (agents) => writeFileSync(agentsFile, typeof agents === 'string' ? agents : JSON.stringify(agents)),
    sessionFile: (pid, data) => writeFileSync(join(configDir, 'sessions', `${pid}.json`), JSON.stringify(data)),
    transcript: (cwd, sessionId, lines) => {
      const dir = projectDir(configDir, cwd)
      mkdirSync(dir, { recursive: true })
      return write(join(dir, `${sessionId}.jsonl`), lines)
    },
    subagent: (cwd, sessionId, agentId) => {
      const dir = join(projectDir(configDir, cwd), sessionId, 'subagents')
      mkdirSync(dir, { recursive: true })
      return write(join(dir, `agent-${agentId}.jsonl`), [{ type: 'user', isSidechain: true, message: { content: 'go' } }])
    },
    calls: () => {
      try {
        return readFileSync(log, 'utf8').split('\n').filter(Boolean).map((l) => l.split(' '))
      } catch {
        return []
      }
    },
    lastConfigDir: () => {
      try {
        return readFileSync(envLog, 'utf8')
      } catch {
        return ''
      }
    },
    close: () => rmSync(root, { recursive: true, force: true }),
  }
}

// ---- Synthetic transcript entries ----

const at = (t: number) => new Date(t).toISOString()

export const userPrompt = (text: string, t: number, uuid = `u-${t}`) => ({ type: 'user', uuid, timestamp: at(t), isSidechain: false, message: { role: 'user', content: text } })

export const assistantText = (text: string, t: number, uuid = `a-${t}`) => ({
  type: 'assistant',
  uuid,
  timestamp: at(t),
  isSidechain: false,
  message: { role: 'assistant', content: [{ type: 'text', text }] },
})

export const toolUse = (id: string, name: string, input: unknown, t: number) => ({
  type: 'assistant',
  uuid: `a-${id}`,
  timestamp: at(t),
  isSidechain: false,
  message: { role: 'assistant', content: [{ type: 'tool_use', id, name, input }] },
})

export const toolResult = (id: string, content: string, t: number) => ({
  type: 'user',
  uuid: `r-${id}`,
  timestamp: at(t),
  isSidechain: false,
  message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: id, content }] },
})

export const turnEnd = (t: number, uuid = `turn-${t}`) => ({ type: 'system', subtype: 'turn_duration', uuid, timestamp: at(t), durationMs: 1000, isSidechain: false })

export const apiError = (text: string, t: number, uuid = `err-${t}`) => ({
  type: 'assistant',
  uuid,
  timestamp: at(t),
  isSidechain: false,
  isApiErrorMessage: true,
  message: { role: 'assistant', model: '<synthetic>', content: [{ type: 'text', text }] },
})

export const interrupted = (t: number, uuid = `int-${t}`) => ({
  type: 'user',
  uuid,
  timestamp: at(t),
  isSidechain: false,
  message: { role: 'user', content: [{ type: 'text', text: '[Request interrupted by user]' }] },
})
