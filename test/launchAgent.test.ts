import { describe, expect, it } from 'vitest'
import { agentLabel, agentPlist, agentPlistPath, parseLaunchctlPrint } from '../server/lib/launchAgent.ts'

const spec = {
  label: 'com.mission-control.ptyd',
  shell: '/bin/zsh',
  node: "/Users/me/.local/share/mise/installs/node/24.1.0/bin/node",
  projectRoot: "/Users/me/dev/mission control's",
  log: '/Users/me/.mission-control/ptyd.log',
  env: { PATH: '/opt/homebrew/bin:/usr/bin:/bin', LANG: 'en_US.UTF-8' },
}

describe('launch agent', () => {
  it('has its own label for an isolated MC_HOME', () => {
    expect(agentLabel({})).toBe('com.mission-control.ptyd')
    expect(agentLabel({ MC_HOME: '/var/folders/x/mc-smoke-AbC_1' })).toBe('com.mission-control.ptyd.mc-smoke-AbC-1')
    expect(agentPlistPath('/Users/me', 'com.mission-control.ptyd')).toBe('/Users/me/Library/LaunchAgents/com.mission-control.ptyd.plist')
  })

  it('runs ptyd once at login, node directly', () => {
    const plist = agentPlist(spec)
    expect(plist).toContain('<key>RunAtLoad</key>\n  <true/>')
    expect(plist).not.toContain('KeepAlive')
    // Not through a shell: macOS refuses ~/Documents to a /bin/zsh launchd starts
    expect(plist).toContain(
      `<key>ProgramArguments</key>\n  <array>\n    <string>/Users/me/.local/share/mise/installs/node/24.1.0/bin/node</string>\n    <string>/Users/me/dev/mission control's/ptyd/index.ts</string>\n  </array>`,
    )
    expect(plist).toContain('<key>SHELL</key>\n    <string>/bin/zsh</string>')
    expect(plist).toContain('<key>LANG</key>\n    <string>en_US.UTF-8</string>')
    expect(plist).toContain('<key>PATH</key>\n    <string>/opt/homebrew/bin:/usr/bin:/bin</string>')
    expect(plist).toContain('<key>StandardErrorPath</key>\n  <string>/Users/me/.mission-control/ptyd.log</string>')
    expect(agentPlist({ ...spec, projectRoot: '/a&b<c' })).toContain('<string>/a&amp;b&lt;c</string>')
  })

  it('reads the state and PID of launchctl print', () => {
    const running = 'gui/501/com.mission-control.ptyd = {\n\tactive count = 1\n\tstate = running\n\n\tprogram = /bin/zsh\n\tpid = 4242\n}'
    expect(parseLaunchctlPrint(running)).toEqual({ state: 'running', pid: 4242 })
    expect(parseLaunchctlPrint('gui/501/x = {\n\tstate = not running\n\tlast exit code = 0\n}')).toEqual({ state: 'not running', pid: null })
  })
})
