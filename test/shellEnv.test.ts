import { describe, expect, it } from 'vitest'
import { mergeShellEnv, parseShellEnv } from '../server/lib/shellEnv.ts'

const launchd = { PATH: '/usr/bin:/bin:/usr/sbin:/sbin', HOME: '/Users/me', __CFBundleIdentifier: 'com.mission-control.app' }

describe('login shell environment', () => {
  it('reads the variables between the marks, whatever the profile printed', () => {
    const out = 'Welcome back!\n_MC_SHELL_ENV_PATH=/opt/homebrew/bin:/usr/bin\0NOTE=two\nlines\0EMPTY=\0_MC_SHELL_ENV_\ngoodbye'
    expect(parseShellEnv(out)).toEqual({ PATH: '/opt/homebrew/bin:/usr/bin', NOTE: 'two\nlines', EMPTY: '' })
  })

  it('gives up without both marks', () => {
    expect(parseShellEnv('')).toBeNull()
    expect(parseShellEnv('_MC_SHELL_ENV_PATH=/usr/bin\0')).toBeNull()
  })

  it("takes the shell's variables over launchd's, not the shell's own", () => {
    const shell = { PATH: '/opt/homebrew/bin:/usr/bin:/bin', LANG: 'fr_FR.UTF-8', PWD: '/Users/me', SHLVL: '1', _: '/usr/bin/env' }
    expect(mergeShellEnv(launchd, shell, '/Users/me')).toEqual({ ...launchd, PATH: '/opt/homebrew/bin:/usr/bin:/bin', LANG: 'fr_FR.UTF-8' })
  })

  it('adds the usual tool directories and UTF-8 when the shell said nothing', () => {
    const env = mergeShellEnv(launchd, null, '/Users/me')
    expect(env.PATH).toBe('/opt/homebrew/bin:/usr/local/bin:/Users/me/.asdf/shims:/Users/me/.local/bin:/usr/bin:/bin:/usr/sbin:/sbin')
    expect(env.LANG).toBe('en_US.UTF-8')
  })
})
