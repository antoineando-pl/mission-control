import { mkdtempSync, rmSync } from 'node:fs'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { PtydClient } from '../ptyd/client.ts'
import { lineSplitter } from '../shared/ptyd-protocol.ts'

describe('lineSplitter', () => {
  it('keeps multi-byte characters whole when a socket read splits them', () => {
    const lines: string[] = []
    const feed = lineSplitter((l) => lines.push(l))
    const bytes = Buffer.from('{"data":"─🬀─"}\n', 'utf8')
    // Cut inside the 3-byte "─" and inside the 4-byte sextant
    for (const [a, b] of [[0, 10], [10, 14], [14, bytes.length]] as const) feed(bytes.subarray(a, b))
    expect(lines).toEqual(['{"data":"─🬀─"}'])
  })

  it('splits several lines and keeps the remainder', () => {
    const lines: string[] = []
    const feed = lineSplitter((l) => lines.push(l))
    feed('a\nb\nc')
    feed('d\n')
    expect(lines).toEqual(['a', 'b', 'cd'])
  })
})

describe('PtydClient', () => {
  it('rejects requests made after the connection closed instead of hanging', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'mc-sock-'))
    const path = join(dir, 's.sock')
    const server = createServer((s) => s.end())
    await new Promise<void>((r) => server.listen(path, r))
    const client = await PtydClient.connect(path)
    await new Promise((r) => client.once('close', r))
    await expect(client.list()).rejects.toThrow(/closed/)
    server.close()
    rmSync(dir, { recursive: true, force: true })
  })
})
