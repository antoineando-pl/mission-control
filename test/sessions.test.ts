import { describe, expect, it } from 'vitest'
import { isLive, parseSessionFile } from '../server/collectors/sessions.ts'

const file = {
  pid: 123,
  sessionId: '8678d514-0000-0000-0000-000000000000',
  cwd: '/Users/me/repo.feature',
  status: 'idle',
  procStart: 'Mon Nov  2 09:43:55 2026',
}

describe('parseSessionFile', () => {
  it('parses a valid session file', () => {
    expect(parseSessionFile(JSON.stringify(file))?.pid).toBe(123)
  })
  it('rejects invalid JSON or missing fields', () => {
    expect(parseSessionFile('{')).toBeNull()
    expect(parseSessionFile(JSON.stringify({ pid: 1 }))).toBeNull()
  })
})

describe('isLive', () => {
  it('is live when the PID runs and started at the recorded time (whitespace-insensitive)', () => {
    expect(isLive(file, new Map([[123, { ppid: 1, start: 'Mon Nov 2 09:43:55 2026' }]]))).toBe(true)
  })
  it('is not live when the PID is not running', () => {
    expect(isLive(file, new Map())).toBe(false)
  })
  it('is not live when the PID was reused by another process', () => {
    expect(isLive(file, new Map([[123, { ppid: 1, start: 'Tue Nov 3 10:00:00 2026' }]]))).toBe(false)
  })
})
